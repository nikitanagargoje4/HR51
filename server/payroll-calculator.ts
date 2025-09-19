import { 
  User, SalaryComponent, EmployeeSalaryComponent, PayrollCalculation, 
  PayrollLineItem, Attendance, LeaveRequest, EmployeeLoan, TaxSlab, 
  InsertPayrollCalculation, InsertPayrollLineItem 
} from "@shared/schema";
import { IStorage } from "./storage";
import { format, differenceInDays, startOfMonth, endOfMonth, isWithinInterval, isSameDay, parseISO } from "date-fns";

export interface PayrollCalculationInput {
  payrunId: number;
  employee: User;
  payPeriodStart: Date;
  payPeriodEnd: Date;
  workingDaysInMonth: number;
}

export interface PayrollCalculationResult {
  calculation: InsertPayrollCalculation;
  lineItems: InsertPayrollLineItem[];
}

export class PayrollCalculator {
  constructor(private storage: IStorage) {}

  /**
   * Calculate comprehensive payroll for an employee
   */
  async calculateEmployeePayroll(input: PayrollCalculationInput): Promise<PayrollCalculationResult> {
    const { payrunId, employee, payPeriodStart, payPeriodEnd, workingDaysInMonth } = input;

    // Get employee's salary components
    const salaryComponents = await this.storage.getSalaryComponents();
    const employeeSalaryComponents = await this.storage.getEmployeeSalaryComponents(employee.id);
    
    // Get attendance data for the period
    const attendanceData = await this.getAttendanceForPeriod(employee.id, payPeriodStart, payPeriodEnd);
    
    // Get leave data for the period
    const leaveData = await this.getLeaveForPeriod(employee.id, payPeriodStart, payPeriodEnd);
    
    // Get active loans for the employee
    const activeLoans = await this.getActiveLoans(employee.id, payPeriodStart);
    
    // Get tax slabs for current financial year
    const financialYear = this.getFinancialYear(payPeriodStart);
    const taxSlabs = await this.storage.getTaxSlabsByYear(financialYear);

    // Calculate working days, leaves, and overtime
    const workingDaysCalculation = this.calculateWorkingDaysAndLeave(
      workingDaysInMonth, attendanceData, leaveData, payPeriodStart, payPeriodEnd
    );

    // Calculate base salary (prorated if needed)
    const baseSalary = this.calculateProratedBaseSalary(
      employee, payPeriodStart, payPeriodEnd, workingDaysCalculation.actualWorkingDays, workingDaysInMonth
    );

    // Calculate salary components
    const componentCalculations = await this.calculateSalaryComponents(
      salaryComponents, employeeSalaryComponents, baseSalary, employee
    );

    // Calculate overtime
    const overtimeCalculation = this.calculateOvertime(attendanceData, employee.salary || 0);

    // Calculate loan deductions
    const loanDeductions = this.calculateLoanDeductions(activeLoans);

    // Calculate tax deductions
    const taxCalculation = this.calculateTax(componentCalculations.grossSalary, taxSlabs);

    // Aggregate all calculations
    const totalAllowances = componentCalculations.allowances.reduce((sum, item) => sum + item.amount, 0);
    const totalDeductions = componentCalculations.deductions.reduce((sum, item) => sum + item.amount, 0) + 
                           loanDeductions + taxCalculation.totalTax;
    const totalBenefits = componentCalculations.benefits.reduce((sum, item) => sum + item.amount, 0);

    const grossSalary = baseSalary + totalAllowances + overtimeCalculation.amount;
    const netSalary = grossSalary - totalDeductions;

    // Create payroll calculation record
    const calculation: InsertPayrollCalculation = {
      payrunId,
      employeeId: employee.id,
      basicSalary: baseSalary,
      grossSalary,
      totalDeductions,
      netSalary,
      overtimeHours: overtimeCalculation.hours,
      overtimeAmount: overtimeCalculation.amount,
      leaveDeduction: workingDaysCalculation.leaveDeduction,
      lossOfPayDays: workingDaysCalculation.unpaidLeaveDays,
      workingDays: workingDaysCalculation.actualWorkingDays,
      paidLeaveDays: workingDaysCalculation.paidLeaveDays,
      unpaidLeaveDays: workingDaysCalculation.unpaidLeaveDays,
      isApproved: false
    };

    // Create line items
    const lineItems: InsertPayrollLineItem[] = [];
    
    // Add basic salary line item
    if (baseSalary > 0) {
      const basicComponent = salaryComponents.find(c => c.code === 'BASIC');
      if (basicComponent) {
        lineItems.push({
          payrollCalculationId: 0, // Will be set after calculation is created
          componentId: basicComponent.id,
          amount: baseSalary,
          calculatedValue: baseSalary,
          notes: workingDaysCalculation.actualWorkingDays < workingDaysInMonth ? 
            `Prorated for ${workingDaysCalculation.actualWorkingDays}/${workingDaysInMonth} days` : null
        });
      }
    }

    // Add allowances
    componentCalculations.allowances.forEach(item => {
      lineItems.push({
        payrollCalculationId: 0,
        componentId: item.componentId,
        amount: item.amount,
        calculatedValue: item.calculatedValue,
        notes: item.notes
      });
    });

    // Add overtime if applicable
    if (overtimeCalculation.amount > 0) {
      // Create a special overtime component line item
      lineItems.push({
        payrollCalculationId: 0,
        componentId: 0, // Special case for overtime
        amount: overtimeCalculation.amount,
        calculatedValue: overtimeCalculation.amount,
        notes: `Overtime: ${overtimeCalculation.hours} hours @ ${overtimeCalculation.rate} per hour`
      });
    }

    // Add deductions
    componentCalculations.deductions.forEach(item => {
      lineItems.push({
        payrollCalculationId: 0,
        componentId: item.componentId,
        amount: -item.amount, // Negative for deductions
        calculatedValue: -item.calculatedValue,
        notes: item.notes
      });
    });

    // Add loan deductions
    if (loanDeductions > 0) {
      lineItems.push({
        payrollCalculationId: 0,
        componentId: 0, // Special case for loans
        amount: -loanDeductions,
        calculatedValue: -loanDeductions,
        notes: `Loan EMI deductions`
      });
    }

    // Add tax deductions
    if (taxCalculation.totalTax > 0) {
      const tdsComponent = salaryComponents.find(c => c.code === 'TDS');
      if (tdsComponent) {
        lineItems.push({
          payrollCalculationId: 0,
          componentId: tdsComponent.id,
          amount: -taxCalculation.totalTax,
          calculatedValue: -taxCalculation.totalTax,
          notes: `TDS calculated on annual income`
        });
      }
    }

    // Add benefits (informational, not affecting net salary)
    componentCalculations.benefits.forEach(item => {
      lineItems.push({
        payrollCalculationId: 0,
        componentId: item.componentId,
        amount: 0, // Benefits don't affect net salary directly
        calculatedValue: item.amount,
        notes: `Company benefit: ${item.notes}`
      });
    });

    return { calculation, lineItems };
  }

  /**
   * Get attendance records for a specific period
   */
  private async getAttendanceForPeriod(employeeId: number, startDate: Date, endDate: Date): Promise<Attendance[]> {
    const allAttendance = await this.storage.getAttendanceByUser(employeeId);
    return allAttendance.filter(record => {
      if (!record.date) return false;
      const recordDate = new Date(record.date);
      return isWithinInterval(recordDate, { start: startDate, end: endDate });
    });
  }

  /**
   * Get approved leave records for a specific period
   */
  private async getLeaveForPeriod(employeeId: number, startDate: Date, endDate: Date): Promise<LeaveRequest[]> {
    const allLeaves = await this.storage.getLeaveRequestsByUser(employeeId);
    return allLeaves.filter(leave => {
      if (leave.status !== 'approved') return false;
      
      const leaveStart = new Date(leave.startDate);
      const leaveEnd = new Date(leave.endDate);
      
      // Check if leave period overlaps with pay period
      return (
        isWithinInterval(leaveStart, { start: startDate, end: endDate }) ||
        isWithinInterval(leaveEnd, { start: startDate, end: endDate }) ||
        (leaveStart <= startDate && leaveEnd >= endDate)
      );
    });
  }

  /**
   * Get active employee loans
   */
  private async getActiveLoans(employeeId: number, periodDate: Date): Promise<EmployeeLoan[]> {
    const loans = await this.storage.getEmployeeLoans(employeeId);
    return loans.filter(loan => {
      if (loan.status !== 'active') return false;
      
      const loanStart = new Date(loan.startDate);
      const loanEnd = loan.endDate ? new Date(loan.endDate) : null;
      
      return loanStart <= periodDate && (!loanEnd || loanEnd >= periodDate);
    });
  }

  /**
   * Calculate working days, leave days, and leave deductions
   */
  private calculateWorkingDaysAndLeave(
    totalWorkingDays: number, 
    attendance: Attendance[], 
    leaves: LeaveRequest[],
    periodStart: Date,
    periodEnd: Date
  ) {
    let paidLeaveDays = 0;
    let unpaidLeaveDays = 0;
    let leaveDeduction = 0;

    // Calculate leave days
    leaves.forEach(leave => {
      const leaveStart = new Date(leave.startDate);
      const leaveEnd = new Date(leave.endDate);
      
      // Calculate overlap with pay period
      const overlapStart = leaveStart > periodStart ? leaveStart : periodStart;
      const overlapEnd = leaveEnd < periodEnd ? leaveEnd : periodEnd;
      
      if (overlapStart <= overlapEnd) {
        const leaveDays = differenceInDays(overlapEnd, overlapStart) + 1;
        
        if (leave.type === 'unpaid') {
          unpaidLeaveDays += leaveDays;
        } else {
          paidLeaveDays += leaveDays;
        }
      }
    });

    // Calculate actual working days (accounting for unpaid leave)
    const actualWorkingDays = Math.max(0, totalWorkingDays - unpaidLeaveDays);
    
    // Calculate leave deduction (only for unpaid leave)
    if (unpaidLeaveDays > 0) {
      leaveDeduction = Math.round((unpaidLeaveDays / totalWorkingDays) * 100 * 100); // Convert to paise percentage
    }

    return {
      actualWorkingDays,
      paidLeaveDays,
      unpaidLeaveDays,
      leaveDeduction
    };
  }

  /**
   * Calculate prorated base salary for new joiners or mid-month changes
   */
  private calculateProratedBaseSalary(
    employee: User, 
    periodStart: Date, 
    periodEnd: Date,
    actualWorkingDays: number,
    totalWorkingDays: number
  ): number {
    if (!employee.salary) return 0;
    
    // Check if employee joined mid-month
    const joinDate = new Date(employee.joinDate || new Date());
    const monthStart = startOfMonth(periodStart);
    
    if (joinDate > monthStart && joinDate <= periodEnd) {
      // Prorate salary from join date
      const daysFromJoining = differenceInDays(periodEnd, joinDate) + 1;
      const proratedDays = Math.min(daysFromJoining, actualWorkingDays);
      return Math.round((employee.salary * proratedDays) / totalWorkingDays);
    }
    
    // Check for unpaid leave proration
    if (actualWorkingDays < totalWorkingDays) {
      return Math.round((employee.salary * actualWorkingDays) / totalWorkingDays);
    }
    
    return employee.salary;
  }

  /**
   * Calculate salary components (allowances, deductions, benefits)
   */
  private async calculateSalaryComponents(
    allComponents: SalaryComponent[],
    employeeComponents: EmployeeSalaryComponent[],
    baseSalary: number,
    employee: User
  ) {
    const allowances: any[] = [];
    const deductions: any[] = [];
    const benefits: any[] = [];
    
    let grossSalary = baseSalary;

    for (const component of allComponents) {
      if (!component.isActive || component.code === 'BASIC') continue;
      
      // Get employee-specific value or use default
      const employeeComponent = employeeComponents.find(ec => ec.componentId === component.id);
      const value = employeeComponent?.value || component.defaultValue;
      
      if (value === 0) continue;

      let calculatedAmount = 0;
      
      if (component.isPercentage) {
        // Calculate percentage of base salary
        calculatedAmount = Math.round((baseSalary * value) / 10000); // value is in basis points
      } else {
        // Fixed amount
        calculatedAmount = value;
      }

      const lineItem = {
        componentId: component.id,
        amount: calculatedAmount,
        calculatedValue: calculatedAmount,
        notes: component.description
      };

      if (component.type === 'allowance') {
        allowances.push(lineItem);
        grossSalary += calculatedAmount;
      } else if (component.type === 'deduction') {
        deductions.push(lineItem);
      } else if (component.type === 'benefit') {
        benefits.push(lineItem);
      }
    }

    return { allowances, deductions, benefits, grossSalary };
  }

  /**
   * Calculate overtime based on attendance data
   */
  private calculateOvertime(attendance: Attendance[], baseSalary: number): { hours: number; amount: number; rate: number } {
    let totalOvertimeHours = 0;
    const standardWorkingHours = 8; // 8 hours per day
    const overtimeMultiplier = 1.5; // 1.5x regular rate
    
    attendance.forEach(record => {
      if (record.checkInTime && record.checkOutTime) {
        const checkIn = new Date(record.checkInTime);
        const checkOut = new Date(record.checkOutTime);
        
        const workedMilliseconds = checkOut.getTime() - checkIn.getTime();
        const workedHours = workedMilliseconds / (1000 * 60 * 60);
        
        if (workedHours > standardWorkingHours) {
          totalOvertimeHours += (workedHours - standardWorkingHours);
        }
      }
    });

    // Calculate hourly rate from monthly salary
    const monthlyWorkingHours = 22 * standardWorkingHours; // Assuming 22 working days
    const hourlyRate = baseSalary / monthlyWorkingHours;
    const overtimeRate = hourlyRate * overtimeMultiplier;
    const overtimeAmount = Math.round(totalOvertimeHours * overtimeRate);

    return {
      hours: Math.round(totalOvertimeHours * 100) / 100, // Round to 2 decimal places
      amount: overtimeAmount,
      rate: Math.round(overtimeRate)
    };
  }

  /**
   * Calculate loan deductions
   */
  private calculateLoanDeductions(loans: EmployeeLoan[]): number {
    return loans.reduce((total, loan) => total + loan.monthlyDeduction, 0);
  }

  /**
   * Calculate tax based on income tax slabs
   */
  private calculateTax(annualIncome: number, taxSlabs: TaxSlab[]): { totalTax: number; monthlyTax: number } {
    if (!taxSlabs.length) return { totalTax: 0, monthlyTax: 0 };
    
    // Convert monthly income to annual (multiply by 12)
    const yearlyIncome = annualIncome * 12;
    
    let totalTax = 0;
    
    // Sort tax slabs by income range
    const sortedSlabs = taxSlabs
      .filter(slab => slab.isActive)
      .sort((a, b) => a.minIncome - b.minIncome);
    
    for (const slab of sortedSlabs) {
      const slabMinIncome = slab.minIncome;
      const slabMaxIncome = slab.maxIncome || Infinity;
      
      if (yearlyIncome <= slabMinIncome) break;
      
      const taxableIncome = Math.min(yearlyIncome, slabMaxIncome) - slabMinIncome;
      const slabTax = Math.round((taxableIncome * slab.taxRate) / 10000); // taxRate is in basis points
      const cess = Math.round((slabTax * slab.cess) / 10000);
      
      totalTax += slabTax + cess;
    }
    
    // Monthly tax deduction
    const monthlyTax = Math.round(totalTax / 12);
    
    return { totalTax, monthlyTax };
  }

  /**
   * Get financial year for a given date
   */
  private getFinancialYear(date: Date): string {
    const year = date.getFullYear();
    const month = date.getMonth(); // 0-based
    
    if (month >= 3) { // April onwards
      return `${year}-${(year + 1).toString().slice(-2)}`;
    } else { // January to March
      return `${year - 1}-${year.toString().slice(-2)}`;
    }
  }

  /**
   * Calculate working days in a month (excluding weekends and holidays)
   */
  async calculateWorkingDaysInMonth(year: number, month: number): Promise<number> {
    const holidays = await this.storage.getHolidays();
    const monthStart = new Date(year, month - 1, 1);
    const monthEnd = endOfMonth(monthStart);
    
    let workingDays = 0;
    let currentDate = new Date(monthStart);
    
    while (currentDate <= monthEnd) {
      const dayOfWeek = currentDate.getDay();
      
      // Skip weekends (Saturday = 6, Sunday = 0)
      if (dayOfWeek !== 0 && dayOfWeek !== 6) {
        // Check if it's not a holiday
        const isHoliday = holidays.some(holiday => 
          isSameDay(new Date(holiday.date), currentDate)
        );
        
        if (!isHoliday) {
          workingDays++;
        }
      }
      
      currentDate.setDate(currentDate.getDate() + 1);
    }
    
    return workingDays;
  }
}