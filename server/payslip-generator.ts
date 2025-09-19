import jsPDF from 'jspdf';
import 'jspdf-autotable';
import { format, getYear } from 'date-fns';
import { 
  User, PayrollCalculation, PayrollLineItem, SalaryComponent, 
  Department, Payslip, InsertPayslip, YtdSummary, InsertYtdSummary
} from '@shared/schema';
import { IStorage } from './storage';
import path from 'path';
import fs from 'fs/promises';

// Extend jsPDF type to include autoTable
declare module 'jspdf' {
  interface jsPDF {
    autoTable: (options: any) => jsPDF;
  }
}

export interface CompanyInfo {
  name: string;
  address: string;
  city: string;
  state: string;
  zipCode: string;
  phone: string;
  email: string;
  website?: string;
  logo?: string;
  registrationNumber?: string;
  taxId?: string;
}

export interface PayslipGenerationOptions {
  payrollCalculationId: number;
  payrunId: number;
  generatePDF?: boolean;
  sendEmail?: boolean;
  companyInfo?: CompanyInfo;
}

export interface PayslipData {
  payslip: Payslip;
  employee: User;
  department: Department;
  payrollCalculation: PayrollCalculation;
  lineItems: PayrollLineItem[];
  salaryComponents: SalaryComponent[];
  ytdSummary: YtdSummary;
  companyInfo: CompanyInfo;
}

export class PayslipGenerator {
  private defaultCompanyInfo: CompanyInfo = {
    name: 'HR Connect Solutions',
    address: '123 Business Center',
    city: 'Mumbai',
    state: 'Maharashtra',
    zipCode: '400001',
    phone: '+91 22 1234 5678',
    email: 'hr@hrconnect.com',
    website: 'www.hrconnect.com',
    registrationNumber: 'CIN: U72200MH2024PTC123456',
    taxId: 'GSTIN: 27AABCU9603R1ZX'
  };

  constructor(private storage: IStorage) {}

  /**
   * Generate a comprehensive payslip with PDF and YTD calculations
   */
  async generatePayslip(options: PayslipGenerationOptions): Promise<PayslipData> {
    const { payrollCalculationId, payrunId } = options;

    // Fetch payroll calculation data
    const payrollCalculation = await this.storage.getPayrollCalculation(payrollCalculationId);
    if (!payrollCalculation) {
      throw new Error('Payroll calculation not found');
    }

    // Fetch employee data
    const employee = await this.storage.getUser(payrollCalculation.employeeId);
    if (!employee) {
      throw new Error('Employee not found');
    }

    // Fetch department data
    const department = employee.departmentId 
      ? await this.storage.getDepartment(employee.departmentId)
      : null;

    // Fetch payrun data
    const payrun = await this.storage.getPayrun(payrunId);
    if (!payrun) {
      throw new Error('Payrun not found');
    }

    // Fetch line items and salary components
    const lineItems = await this.storage.getPayrollLineItemsByCalculation(payrollCalculationId);
    const allSalaryComponents = await this.storage.getSalaryComponents();
    const salaryComponents = allSalaryComponents.filter(sc => 
      lineItems.some(li => li.componentId === sc.id)
    );

    // Generate or update YTD summary
    const ytdSummary = await this.generateYTDSummary(employee.id, payrollCalculation);

    // Generate payslip number
    const payslipNumber = await this.generatePayslipNumber(payrun.period, employee.employeeId);

    // Prepare company info
    const companyInfo = options.companyInfo || this.defaultCompanyInfo;

    // Create payslip record
    const payslipData: InsertPayslip = {
      payrollCalculationId,
      employeeId: employee.id,
      payrunId,
      payslipNumber,
      payPeriod: payrun.name,
      status: 'generated',
      generatedAt: new Date(),
      companyInfo: JSON.stringify(companyInfo),
      employeeInfo: JSON.stringify({
        id: employee.id,
        employeeId: employee.employeeId,
        name: `${employee.firstName} ${employee.lastName}`,
        email: employee.email,
        position: employee.position,
        department: department?.name,
        joinDate: employee.joinDate,
        bankAccount: {
          number: employee.bankAccountNumber,
          name: employee.bankAccountHolderName,
          bank: employee.bankName,
          ifsc: employee.bankIFSCCode,
          type: employee.bankAccountType
        }
      }),
      payslipData: JSON.stringify({
        calculation: payrollCalculation,
        lineItems,
        components: salaryComponents
      }),
      ytdData: JSON.stringify(ytdSummary),
      createdById: payrollCalculation.employeeId, // System generated
    };

    const payslip = await this.storage.createPayslip(payslipData);

    // Generate PDF if requested
    if (options.generatePDF !== false) {
      const pdfPath = await this.generatePDF(payslip, employee, department, payrollCalculation, lineItems, salaryComponents, ytdSummary, companyInfo);
      await this.storage.updatePayslip(payslip.id, { pdfPath });
    }

    return {
      payslip,
      employee,
      department: department || { id: 0, name: 'Unassigned', description: null },
      payrollCalculation,
      lineItems,
      salaryComponents,
      ytdSummary,
      companyInfo
    };
  }

  /**
   * Generate or update Year-to-Date summary for employee
   */
  private async generateYTDSummary(employeeId: number, currentCalculation: PayrollCalculation): Promise<YtdSummary> {
    const financialYear = this.getFinancialYear(new Date());
    
    // Get existing YTD summary or create new one
    let ytdSummary = await this.storage.getYtdSummaryByEmployee(employeeId, financialYear);
    
    // Get all payroll calculations for current financial year
    const allCalculations = await this.storage.getPayrollCalculationsByEmployee(employeeId);
    const fyCalculations = allCalculations.filter(calc => {
      const calcDate = new Date(calc.calculatedAt);
      return this.getFinancialYear(calcDate) === financialYear;
    });

    // Calculate YTD totals
    const ytdTotals = this.calculateYTDTotals(fyCalculations);
    
    // Get monthly breakdown
    const monthlyBreakdown = this.generateMonthlyBreakdown(fyCalculations);
    
    // Get component-wise breakdown
    const componentBreakdown = await this.generateComponentBreakdown(fyCalculations);

    const ytdData: InsertYtdSummary = {
      employeeId,
      financialYear,
      lastUpdated: new Date(),
      ...ytdTotals,
      monthlyBreakdown: JSON.stringify(monthlyBreakdown),
      componentBreakdown: JSON.stringify(componentBreakdown)
    };

    if (ytdSummary) {
      const updated = await this.storage.updateYtdSummary(ytdSummary.id, ytdData);
      return updated || ytdSummary;
    } else {
      return await this.storage.createYtdSummary(ytdData);
    }
  }

  /**
   * Calculate YTD totals from payroll calculations
   */
  private calculateYTDTotals(calculations: PayrollCalculation[]) {
    return calculations.reduce((totals, calc) => ({
      totalGrossSalary: totals.totalGrossSalary + calc.grossSalary,
      totalNetSalary: totals.totalNetSalary + calc.netSalary,
      totalDeductions: totals.totalDeductions + calc.totalDeductions,
      totalTaxDeducted: totals.totalTaxDeducted + (calc.totalDeductions * 0.1), // Approximate tax portion
      totalPfContribution: totals.totalPfContribution + (calc.grossSalary * 0.12), // 12% PF
      totalBonuses: totals.totalBonuses + 0, // To be calculated from bonus components
      totalOvertimeAmount: totals.totalOvertimeAmount + (calc.overtimeAmount || 0),
      totalOvertimeHours: totals.totalOvertimeHours + Math.round((calc.overtimeHours || 0) * 100),
      totalLeaveDays: totals.totalLeaveDays + (calc.paidLeaveDays || 0) + (calc.unpaidLeaveDays || 0),
      totalWorkingDays: totals.totalWorkingDays + calc.workingDays
    }), {
      totalGrossSalary: 0,
      totalNetSalary: 0,
      totalDeductions: 0,
      totalTaxDeducted: 0,
      totalPfContribution: 0,
      totalBonuses: 0,
      totalOvertimeAmount: 0,
      totalOvertimeHours: 0,
      totalLeaveDays: 0,
      totalWorkingDays: 0
    });
  }

  /**
   * Generate monthly breakdown for YTD
   */
  private generateMonthlyBreakdown(calculations: PayrollCalculation[]) {
    const monthlyData = calculations.map(calc => ({
      month: format(new Date(calc.calculatedAt), 'MMM yyyy'),
      grossSalary: calc.grossSalary,
      netSalary: calc.netSalary,
      deductions: calc.totalDeductions,
      workingDays: calc.workingDays,
      overtimeHours: calc.overtimeHours || 0,
      overtimeAmount: calc.overtimeAmount || 0
    }));

    return monthlyData.sort((a, b) => new Date(a.month).getTime() - new Date(b.month).getTime());
  }

  /**
   * Generate component-wise breakdown
   */
  private async generateComponentBreakdown(calculations: PayrollCalculation[]) {
    const componentTotals: Record<string, { total: number; count: number; type: string }> = {};
    
    for (const calc of calculations) {
      const lineItems = await this.storage.getPayrollLineItemsByCalculation(calc.id);
      const components = await this.storage.getSalaryComponents();
      
      for (const item of lineItems) {
        const component = components.find(c => c.id === item.componentId);
        if (component) {
          const key = component.code;
          if (!componentTotals[key]) {
            componentTotals[key] = { total: 0, count: 0, type: component.type };
          }
          componentTotals[key].total += item.amount;
          componentTotals[key].count += 1;
        }
      }
    }

    return componentTotals;
  }

  /**
   * Generate professional PDF payslip
   */
  private async generatePDF(
    payslip: Payslip,
    employee: User,
    department: Department | null,
    calculation: PayrollCalculation,
    lineItems: PayrollLineItem[],
    components: SalaryComponent[],
    ytdSummary: YtdSummary,
    companyInfo: CompanyInfo
  ): Promise<string> {
    const doc = new jsPDF();
    
    // Set font
    doc.setFont('helvetica');

    // Company Header
    this.addCompanyHeader(doc, companyInfo);

    // Payslip Title and Details
    this.addPayslipHeader(doc, payslip, employee, department);

    // Employee Information
    this.addEmployeeDetails(doc, employee, department);

    // Salary Breakdown Table
    this.addSalaryBreakdown(doc, calculation, lineItems, components);

    // YTD Summary
    this.addYTDSummary(doc, ytdSummary);

    // Footer
    this.addFooter(doc, payslip);

    // Save PDF to file system
    const fileName = `payslip_${payslip.payslipNumber}_${format(new Date(), 'yyyyMMdd')}.pdf`;
    const filePath = path.join('uploads', 'payslips', fileName);
    
    // Ensure directory exists
    await fs.mkdir(path.dirname(filePath), { recursive: true });
    
    // Save PDF
    const pdfBuffer = doc.output('arraybuffer');
    await fs.writeFile(filePath, Buffer.from(pdfBuffer));

    return filePath;
  }

  /**
   * Add company header to PDF
   */
  private addCompanyHeader(doc: jsPDF, companyInfo: CompanyInfo) {
    // Company Name
    doc.setFontSize(20);
    doc.setTextColor(0, 51, 102); // Dark blue
    doc.text(companyInfo.name, 20, 30);

    // Company Address
    doc.setFontSize(10);
    doc.setTextColor(100, 100, 100);
    doc.text(companyInfo.address, 20, 40);
    doc.text(`${companyInfo.city}, ${companyInfo.state} ${companyInfo.zipCode}`, 20, 45);
    doc.text(`Phone: ${companyInfo.phone} | Email: ${companyInfo.email}`, 20, 50);
    
    if (companyInfo.website) {
      doc.text(`Website: ${companyInfo.website}`, 20, 55);
    }

    // Registration details
    if (companyInfo.registrationNumber) {
      doc.text(companyInfo.registrationNumber, 20, 65);
    }
    if (companyInfo.taxId) {
      doc.text(companyInfo.taxId, 20, 70);
    }

    // Line separator
    doc.setLineWidth(0.5);
    doc.setDrawColor(200, 200, 200);
    doc.line(20, 75, 190, 75);
  }

  /**
   * Add payslip header information
   */
  private addPayslipHeader(doc: jsPDF, payslip: Payslip, employee: User, department: Department | null) {
    doc.setFontSize(16);
    doc.setTextColor(0, 0, 0);
    doc.text('SALARY SLIP', 20, 90);

    // Payslip details in two columns
    doc.setFontSize(10);
    
    // Left column
    doc.text('Payslip Number:', 20, 105);
    doc.text('Pay Period:', 20, 110);
    doc.text('Generated On:', 20, 115);

    // Right column values
    doc.text(payslip.payslipNumber, 70, 105);
    doc.text(payslip.payPeriod, 70, 110);
    doc.text(format(new Date(payslip.generatedAt || new Date()), 'dd MMM yyyy'), 70, 115);

    // Employee basic info on right side
    doc.text('Employee ID:', 120, 105);
    doc.text('Department:', 120, 110);
    doc.text('Status:', 120, 115);

    doc.text(employee.employeeId || `EMP${employee.id}`, 160, 105);
    doc.text(department?.name || 'Unassigned', 160, 110);
    doc.text(employee.isActive ? 'Active' : 'Inactive', 160, 115);

    // Line separator
    doc.line(20, 125, 190, 125);
  }

  /**
   * Add employee details section
   */
  private addEmployeeDetails(doc: jsPDF, employee: User, department: Department | null) {
    doc.setFontSize(12);
    doc.setTextColor(0, 51, 102);
    doc.text('EMPLOYEE DETAILS', 20, 140);

    doc.setFontSize(10);
    doc.setTextColor(0, 0, 0);

    // Employee info in two columns
    const leftCol = [
      ['Employee Name:', `${employee.firstName} ${employee.lastName}`],
      ['Position:', employee.position || 'Not specified'],
      ['Join Date:', employee.joinDate ? format(new Date(employee.joinDate), 'dd MMM yyyy') : 'Not specified'],
      ['Phone:', employee.phoneNumber || 'Not provided']
    ];

    const rightCol = [
      ['Email:', employee.email],
      ['PAN:', employee.panCard || 'Not provided'],
      ['Bank Account:', employee.bankAccountNumber || 'Not provided'],
      ['IFSC Code:', employee.bankIFSCCode || 'Not provided']
    ];

    let yPos = 150;
    leftCol.forEach(([label, value]) => {
      doc.text(label, 20, yPos);
      doc.text(value, 70, yPos);
      yPos += 8;
    });

    yPos = 150;
    rightCol.forEach(([label, value]) => {
      doc.text(label, 120, yPos);
      doc.text(value, 160, yPos);
      yPos += 8;
    });

    // Line separator
    doc.line(20, 185, 190, 185);
  }

  /**
   * Add salary breakdown table
   */
  private addSalaryBreakdown(doc: jsPDF, calculation: PayrollCalculation, lineItems: PayrollLineItem[], components: SalaryComponent[]) {
    doc.setFontSize(12);
    doc.setTextColor(0, 51, 102);
    doc.text('SALARY BREAKDOWN', 20, 200);

    // Prepare table data
    const earningsData: any[] = [];
    const deductionsData: any[] = [];
    let totalEarnings = 0;
    let totalDeductions = 0;

    // Add basic salary first
    earningsData.push(['Basic Salary', this.formatCurrency(calculation.basicSalary)]);
    totalEarnings += calculation.basicSalary;

    // Process line items
    lineItems.forEach(item => {
      const component = components.find(c => c.id === item.componentId);
      if (component) {
        if (item.amount > 0) {
          earningsData.push([component.name, this.formatCurrency(item.amount)]);
          totalEarnings += item.amount;
        } else if (item.amount < 0) {
          deductionsData.push([component.name, this.formatCurrency(Math.abs(item.amount))]);
          totalDeductions += Math.abs(item.amount);
        }
      }
    });

    // Add overtime if present
    if (calculation.overtimeAmount && calculation.overtimeAmount > 0) {
      earningsData.push([
        `Overtime (${calculation.overtimeHours || 0} hrs)`, 
        this.formatCurrency(calculation.overtimeAmount)
      ]);
      totalEarnings += calculation.overtimeAmount;
    }

    // Create earnings table
    doc.autoTable({
      startY: 210,
      head: [['EARNINGS', 'AMOUNT']],
      body: earningsData,
      foot: [['GROSS SALARY', this.formatCurrency(totalEarnings)]],
      theme: 'grid',
      headStyles: { fillColor: [0, 51, 102], textColor: 255 },
      footStyles: { fillColor: [240, 240, 240], fontStyle: 'bold' },
      margin: { left: 20, right: 100 },
      tableWidth: 85
    });

    // Create deductions table
    const lastY = (doc as any).lastAutoTable.finalY;
    doc.autoTable({
      startY: 210,
      head: [['DEDUCTIONS', 'AMOUNT']],
      body: deductionsData.length > 0 ? deductionsData : [['No deductions', '₹0.00']],
      foot: [['TOTAL DEDUCTIONS', this.formatCurrency(totalDeductions)]],
      theme: 'grid',
      headStyles: { fillColor: [153, 0, 0], textColor: 255 },
      footStyles: { fillColor: [240, 240, 240], fontStyle: 'bold' },
      margin: { left: 105, right: 20 },
      tableWidth: 85
    });

    // Net salary summary
    const finalY = Math.max(lastY, (doc as any).lastAutoTable.finalY) + 10;
    
    doc.setFontSize(14);
    doc.setTextColor(0, 102, 51);
    doc.text('NET SALARY:', 20, finalY);
    doc.text(this.formatCurrency(calculation.netSalary), 60, finalY);

    // Add working days info
    doc.setFontSize(10);
    doc.setTextColor(100, 100, 100);
    doc.text(`Working Days: ${calculation.workingDays}`, 120, finalY - 5);
    if (calculation.paidLeaveDays) {
      doc.text(`Paid Leave: ${calculation.paidLeaveDays} days`, 120, finalY);
    }
    if (calculation.unpaidLeaveDays) {
      doc.text(`Unpaid Leave: ${calculation.unpaidLeaveDays} days`, 120, finalY + 5);
    }
  }

  /**
   * Add YTD summary section
   */
  private addYTDSummary(doc: jsPDF, ytdSummary: YtdSummary) {
    const startY = (doc as any).lastAutoTable ? (doc as any).lastAutoTable.finalY + 20 : 260;
    
    doc.setFontSize(12);
    doc.setTextColor(0, 51, 102);
    doc.text('YEAR-TO-DATE SUMMARY', 20, startY);

    const ytdData = [
      ['Total Gross Salary', this.formatCurrency(ytdSummary.totalGrossSalary)],
      ['Total Deductions', this.formatCurrency(ytdSummary.totalDeductions)],
      ['Total Net Salary', this.formatCurrency(ytdSummary.totalNetSalary)],
      ['Total Working Days', ytdSummary.totalWorkingDays.toString()],
      ['Total Leave Days', ytdSummary.totalLeaveDays.toString()],
      ['Total Overtime Hours', (ytdSummary.totalOvertimeHours / 100).toFixed(1)]
    ];

    doc.autoTable({
      startY: startY + 10,
      body: ytdData,
      theme: 'plain',
      styles: { fontSize: 9 },
      columnStyles: {
        0: { fontStyle: 'bold', cellWidth: 80 },
        1: { halign: 'right', cellWidth: 60 }
      },
      margin: { left: 20, right: 50 }
    });
  }

  /**
   * Add footer to PDF
   */
  private addFooter(doc: jsPDF, payslip: Payslip) {
    const pageHeight = doc.internal.pageSize.height;
    
    doc.setFontSize(8);
    doc.setTextColor(100, 100, 100);
    
    // Footer text
    doc.text('This is a computer-generated payslip and does not require a signature.', 20, pageHeight - 30);
    doc.text('For any queries, please contact HR department.', 20, pageHeight - 25);
    
    // Generate timestamp
    doc.text(`Generated on: ${format(new Date(), 'dd MMM yyyy HH:mm')}`, 20, pageHeight - 15);
    doc.text(`Document ID: ${payslip.payslipNumber}`, 120, pageHeight - 15);
  }

  /**
   * Generate unique payslip number
   */
  private async generatePayslipNumber(period: string, employeeId?: string): Promise<string> {
    const year = getYear(new Date());
    const month = period.split('-')[1] || format(new Date(), 'MM');
    
    // Get count of existing payslips for the period
    const existingPayslips = await this.storage.getPayslips();
    const periodPayslips = existingPayslips.filter(p => p.payPeriod.includes(period));
    const sequenceNumber = (periodPayslips.length + 1).toString().padStart(3, '0');
    
    return `PS-${year}-${month}-${sequenceNumber}`;
  }

  /**
   * Get financial year for a date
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
   * Format currency in Indian Rupees
   */
  private formatCurrency(amount: number): string {
    return new Intl.NumberFormat('en-IN', {
      style: 'currency',
      currency: 'INR'
    }).format(amount / 100); // Convert from paise to rupees
  }

  /**
   * Get payslip data for display/email
   */
  async getPayslipData(payslipId: number): Promise<PayslipData | null> {
    const payslip = await this.storage.getPayslip(payslipId);
    if (!payslip) return null;

    const employee = await this.storage.getUser(payslip.employeeId);
    if (!employee) return null;

    const department = employee.departmentId 
      ? await this.storage.getDepartment(employee.departmentId)
      : null;

    const payrollCalculation = await this.storage.getPayrollCalculation(payslip.payrollCalculationId);
    if (!payrollCalculation) return null;

    const lineItems = await this.storage.getPayrollLineItemsByCalculation(payslip.payrollCalculationId);
    const allSalaryComponents = await this.storage.getSalaryComponents();
    const salaryComponents = allSalaryComponents.filter(sc => 
      lineItems.some(li => li.componentId === sc.id)
    );

    // Parse stored data
    const companyInfo = payslip.companyInfo ? JSON.parse(payslip.companyInfo) : this.defaultCompanyInfo;
    const ytdData = payslip.ytdData ? JSON.parse(payslip.ytdData) : null;

    return {
      payslip,
      employee,
      department: department || { id: 0, name: 'Unassigned', description: null },
      payrollCalculation,
      lineItems,
      salaryComponents,
      ytdSummary: ytdData || await this.generateYTDSummary(employee.id, payrollCalculation),
      companyInfo
    };
  }
}