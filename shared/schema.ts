import { pgTable, text, serial, integer, boolean, timestamp, pgEnum } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod";

// Role enum for role-based access control
export const roleEnum = pgEnum('role', ['admin', 'hr', 'manager', 'employee', 'developer']);

// Department schema
export const departments = pgTable("departments", {
  id: serial("id").primaryKey(),
  name: text("name").notNull().unique(),
  description: text("description"),
});

export const insertDepartmentSchema = createInsertSchema(departments).pick({
  name: true,
  description: true,
});

export type InsertDepartment = z.infer<typeof insertDepartmentSchema>;
export type Department = typeof departments.$inferSelect;

// Gender enum
export const genderEnum = pgEnum('gender', ['male', 'female', 'other', 'prefer_not_to_say']);

// Account type enum
export const accountTypeEnum = pgEnum('account_type', ['savings', 'current', 'salary']);

// Employee status enum for invitation workflow
export const employeeStatusEnum = pgEnum('employee_status', ['invited', 'active', 'inactive']);

// Marital status enum
export const maritalStatusEnum = pgEnum('marital_status', ['single', 'married', 'divorced', 'widowed', 'prefer_not_to_say']);

// Attendance status enum
export const attendanceStatusEnum = pgEnum('attendance_status', ['present', 'absent', 'halfday', 'late']);

// Employee invitations schema for secure token-based invitations
export const employeeInvitations = pgTable("employee_invitations", {
  id: serial("id").primaryKey(),
  token: text("token").notNull().unique(), // Secure UUID token
  email: text("email").notNull(),
  firstName: text("first_name").notNull(),
  lastName: text("last_name").notNull(),
  invitedById: integer("invited_by_id").notNull().references(() => users.id),
  expiresAt: timestamp("expires_at").notNull(), // Token expiration (7 days)
  usedAt: timestamp("used_at"), // When invitation was accepted
  createdAt: timestamp("created_at").defaultNow(),
});

export const insertEmployeeInvitationSchema = createInsertSchema(employeeInvitations).pick({
  token: true,
  email: true,
  firstName: true,
  lastName: true,
  invitedById: true,
  expiresAt: true,
});

export type InsertEmployeeInvitation = z.infer<typeof insertEmployeeInvitationSchema>;
export type EmployeeInvitation = typeof employeeInvitations.$inferSelect;

// User/Employee schema
export const users: any = pgTable("users", {
  id: serial("id").primaryKey(),
  employeeId: text("employee_id").unique(), // Unique employee identifier
  username: text("username").notNull().unique(),
  password: text("password").notNull(),
  email: text("email").notNull().unique(),
  firstName: text("first_name").notNull(),
  lastName: text("last_name").notNull(),
  dateOfBirth: timestamp("date_of_birth"),
  gender: genderEnum("gender"),
  maritalStatus: maritalStatusEnum("marital_status"),
  photoUrl: text("photo_url"),
  role: roleEnum("role").notNull().default('employee'),
  departmentId: integer("department_id").references(() => departments.id),
  position: text("position"),
  joinDate: timestamp("join_date").defaultNow(),
  workLocation: text("work_location"),
  reportingTo: integer("reporting_to").references((): any => users.id),
  phoneNumber: text("phone_number"),
  address: text("address"),
  bankAccountNumber: text("bank_account_number"),
  bankAccountHolderName: text("bank_account_holder_name"),
  bankName: text("bank_name"),
  bankIFSCCode: text("bank_ifsc_code"),
  bankAccountType: accountTypeEnum("bank_account_type"),
  aadhaarCard: text("aadhaar_card"),
  panCard: text("pan_card"),
  salary: integer("salary"),
  isActive: boolean("is_active").default(true),
  status: employeeStatusEnum("status").notNull().default('active'), // Track invitation workflow
  customPermissions: text("custom_permissions").array(),
});

export const insertUserSchema = createInsertSchema(users).pick({
  employeeId: true,
  username: true,
  password: true,
  email: true,
  firstName: true,
  lastName: true,
  dateOfBirth: true,
  gender: true,
  maritalStatus: true,
  photoUrl: true,
  role: true,
  departmentId: true,
  position: true,
  joinDate: true,
  workLocation: true,
  reportingTo: true,
  phoneNumber: true,
  address: true,
  bankAccountNumber: true,
  bankAccountHolderName: true,
  bankName: true,
  bankIFSCCode: true,
  bankAccountType: true,
  aadhaarCard: true,
  panCard: true,
  salary: true,
  status: true,
  customPermissions: true,
});

export type InsertUser = z.infer<typeof insertUserSchema>;
export type User = typeof users.$inferSelect;

// Attendance schema
export const attendanceRecords = pgTable("attendance_records", {
  id: serial("id").primaryKey(),
  userId: integer("user_id").notNull().references(() => users.id),
  checkInTime: timestamp("check_in_time").defaultNow(),
  checkOutTime: timestamp("check_out_time"),
  date: timestamp("date").defaultNow(),
  status: text("status").notNull().default('present'), // present, absent, halfday, late
  notes: text("notes"),
});

// Custom schema to handle date strings from frontend
export const insertAttendanceSchema = z.object({
  userId: z.number(),
  checkInTime: z.union([
    z.date(),
    z.string().transform((str) => new Date(str))
  ]).optional(),
  checkOutTime: z.union([
    z.date(),
    z.string().transform((str) => new Date(str))
  ]).optional(),
  date: z.union([
    z.date(),
    z.string().transform((str) => new Date(str))
  ]).optional(),
  status: z.enum(['present', 'absent', 'halfday', 'late']).optional(),
  notes: z.string().optional(),
});

// Create a specific schema for updating attendance records
export const updateAttendanceSchema = z.object({
  checkInTime: z.union([
    z.date(),
    z.string().transform((str) => new Date(str))
  ]).optional(),
  checkOutTime: z.union([
    z.date(),
    z.string().transform((str) => new Date(str))
  ]).optional(),
  date: z.union([
    z.date(),
    z.string().transform((str) => new Date(str))
  ]).optional(),
  status: z.enum(['present', 'absent', 'halfday', 'late']).optional(),
  notes: z.string().optional(),
});

export type InsertAttendance = z.infer<typeof insertAttendanceSchema>;
export type UpdateAttendance = z.infer<typeof updateAttendanceSchema>;
export type Attendance = typeof attendanceRecords.$inferSelect;

// Leave types enum
export const leaveTypeEnum = pgEnum('leave_type', ['annual', 'sick', 'personal', 'halfday', 'unpaid', 'other', 'workfromhome']);

// Leave request status enum
export const leaveStatusEnum = pgEnum('leave_status', ['pending', 'approved', 'rejected']);

// Leave requests schema
export const leaveRequests = pgTable("leave_requests", {
  id: serial("id").primaryKey(),
  userId: integer("user_id").notNull().references(() => users.id),
  type: leaveTypeEnum("type").notNull(),
  startDate: timestamp("start_date").notNull(),
  endDate: timestamp("end_date").notNull(),
  reason: text("reason"),
  status: leaveStatusEnum("status").default('pending'),
  approvedById: integer("approved_by_id").references(() => users.id),
  createdAt: timestamp("created_at").defaultNow(),
});

export const insertLeaveRequestSchema = createInsertSchema(leaveRequests).pick({
  userId: true,
  type: true,
  startDate: true,
  endDate: true,
  reason: true,
  status: true,
  approvedById: true,
});

export type InsertLeaveRequest = z.infer<typeof insertLeaveRequestSchema>;
export type LeaveRequest = typeof leaveRequests.$inferSelect;

// Holidays schema
export const holidays = pgTable("holidays", {
  id: serial("id").primaryKey(),
  name: text("name").notNull(),
  date: timestamp("date").notNull(),
  description: text("description"),
});

export const insertHolidaySchema = createInsertSchema(holidays).pick({
  name: true,
  date: true,
  description: true,
});

export type InsertHoliday = z.infer<typeof insertHolidaySchema>;
export type Holiday = typeof holidays.$inferSelect;

// Notification type enum
export const notificationTypeEnum = pgEnum('notification_type', ['login', 'logout', 'leave_request', 'leave_approved', 'leave_rejected']);

// Notifications schema
export const notifications = pgTable("notifications", {
  id: serial("id").primaryKey(),
  userId: integer("user_id").notNull().references(() => users.id),
  type: notificationTypeEnum("type").notNull(),
  title: text("title").notNull(),
  message: text("message").notNull(),
  isRead: boolean("is_read").default(false),
  createdAt: timestamp("created_at").defaultNow(),
  relatedUserId: integer("related_user_id").references(() => users.id),
  relatedLeaveId: integer("related_leave_id").references(() => leaveRequests.id),
});

export const insertNotificationSchema = createInsertSchema(notifications).pick({
  userId: true,
  type: true,
  title: true,
  message: true,
  isRead: true,
  relatedUserId: true,
  relatedLeaveId: true,
});

export type InsertNotification = z.infer<typeof insertNotificationSchema>;
export type Notification = typeof notifications.$inferSelect;

// Payment status enum
export const paymentStatusEnum = pgEnum('payment_status', ['pending', 'paid']);

// Payment mode enum
export const paymentModeEnum = pgEnum('payment_mode', ['bank_transfer', 'cheque', 'cash', 'upi']);

// Payment records schema
export const paymentRecords = pgTable("payment_records", {
  id: serial("id").primaryKey(),
  employeeId: integer("employee_id").notNull().references(() => users.id),
  month: text("month").notNull(), // Format: "MMM yyyy" e.g., "Jan 2025"
  paymentStatus: paymentStatusEnum("payment_status").notNull().default('pending'),
  amount: integer("amount").notNull(),
  paymentDate: timestamp("payment_date"),
  paymentMode: paymentModeEnum("payment_mode"),
  referenceNo: text("reference_no"),
  createdAt: timestamp("created_at").defaultNow(),
});

export const insertPaymentRecordSchema = createInsertSchema(paymentRecords).pick({
  employeeId: true,
  month: true,
  paymentStatus: true,
  amount: true,
  paymentDate: true,
  paymentMode: true,
  referenceNo: true,
});

export type InsertPaymentRecord = z.infer<typeof insertPaymentRecordSchema>;
export type PaymentRecord = typeof paymentRecords.$inferSelect;

// Payrun status enum
export const payrunStatusEnum = pgEnum('payrun_status', ['draft', 'processing', 'completed', 'cancelled']);

// Payrun type enum
export const payrunTypeEnum = pgEnum('payrun_type', ['monthly', 'weekly', 'biweekly', 'bonus', 'arrears']);

// Salary component type enum
export const componentTypeEnum = pgEnum('component_type', ['basic', 'allowance', 'deduction', 'benefit', 'tax']);

// Payrun Management Schema
export const payruns = pgTable("payruns", {
  id: serial("id").primaryKey(),
  name: text("name").notNull(), // e.g., "January 2025 Salary"
  type: payrunTypeEnum("type").notNull().default('monthly'),
  period: text("period").notNull(), // e.g., "2025-01" for Jan 2025
  status: payrunStatusEnum("status").notNull().default('draft'),
  totalEmployees: integer("total_employees").default(0),
  totalAmount: integer("total_amount").default(0), // Total payroll amount in paise
  processedEmployees: integer("processed_employees").default(0),
  createdById: integer("created_by_id").notNull().references(() => users.id),
  processedAt: timestamp("processed_at"),
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
});

export const insertPayrunSchema = createInsertSchema(payruns).pick({
  name: true,
  type: true,
  period: true,
  status: true,
  totalEmployees: true,
  totalAmount: true,
  processedEmployees: true,
  createdById: true,
  processedAt: true,
});

export type InsertPayrun = z.infer<typeof insertPayrunSchema>;
export type Payrun = typeof payruns.$inferSelect;

// Salary Components Schema
export const salaryComponents = pgTable("salary_components", {
  id: serial("id").primaryKey(),
  name: text("name").notNull(), // e.g., "Basic Salary", "HRA", "PF", "Medical Insurance"
  code: text("code").notNull().unique(), // e.g., "BASIC", "HRA", "PF", "MEDICAL"
  type: componentTypeEnum("type").notNull(),
  isPercentage: boolean("is_percentage").default(false), // true for %, false for fixed amount
  defaultValue: integer("default_value").default(0), // percentage or fixed amount in paise
  isActive: boolean("is_active").default(true),
  isMandatory: boolean("is_mandatory").default(false), // Required for all employees
  calculationOrder: integer("calculation_order").default(0), // Order of calculation
  description: text("description"),
  createdAt: timestamp("created_at").defaultNow(),
});

export const insertSalaryComponentSchema = createInsertSchema(salaryComponents).pick({
  name: true,
  code: true,
  type: true,
  isPercentage: true,
  defaultValue: true,
  isActive: true,
  isMandatory: true,
  calculationOrder: true,
  description: true,
});

export type InsertSalaryComponent = z.infer<typeof insertSalaryComponentSchema>;
export type SalaryComponent = typeof salaryComponents.$inferSelect;

// Employee Salary Components (Personalized salary structure)
export const employeeSalaryComponents = pgTable("employee_salary_components", {
  id: serial("id").primaryKey(),
  employeeId: integer("employee_id").notNull().references(() => users.id),
  componentId: integer("component_id").notNull().references(() => salaryComponents.id),
  value: integer("value").notNull(), // Amount in paise or percentage
  isActive: boolean("is_active").default(true),
  effectiveFrom: timestamp("effective_from").notNull(),
  effectiveTo: timestamp("effective_to"),
  createdAt: timestamp("created_at").defaultNow(),
});

export const insertEmployeeSalaryComponentSchema = createInsertSchema(employeeSalaryComponents).pick({
  employeeId: true,
  componentId: true,
  value: true,
  isActive: true,
  effectiveFrom: true,
  effectiveTo: true,
});

export type InsertEmployeeSalaryComponent = z.infer<typeof insertEmployeeSalaryComponentSchema>;
export type EmployeeSalaryComponent = typeof employeeSalaryComponents.$inferSelect;

// Payroll calculations for each employee in a payrun
export const payrollCalculations = pgTable("payroll_calculations", {
  id: serial("id").primaryKey(),
  payrunId: integer("payrun_id").notNull().references(() => payruns.id),
  employeeId: integer("employee_id").notNull().references(() => users.id),
  basicSalary: integer("basic_salary").notNull(), // In paise
  grossSalary: integer("gross_salary").notNull(), // In paise
  totalDeductions: integer("total_deductions").notNull(), // In paise
  netSalary: integer("net_salary").notNull(), // In paise
  overtimeHours: integer("overtime_hours").default(0),
  overtimeAmount: integer("overtime_amount").default(0), // In paise
  leaveDeduction: integer("leave_deduction").default(0), // In paise
  lossOfPayDays: integer("loss_of_pay_days").default(0),
  workingDays: integer("working_days").notNull(),
  paidLeaveDays: integer("paid_leave_days").default(0),
  unpaidLeaveDays: integer("unpaid_leave_days").default(0),
  calculatedAt: timestamp("calculated_at").defaultNow(),
  isApproved: boolean("is_approved").default(false),
  approvedById: integer("approved_by_id").references(() => users.id),
  approvedAt: timestamp("approved_at"),
});

export const insertPayrollCalculationSchema = createInsertSchema(payrollCalculations).pick({
  payrunId: true,
  employeeId: true,
  basicSalary: true,
  grossSalary: true,
  totalDeductions: true,
  netSalary: true,
  overtimeHours: true,
  overtimeAmount: true,
  leaveDeduction: true,
  lossOfPayDays: true,
  workingDays: true,
  paidLeaveDays: true,
  unpaidLeaveDays: true,
  isApproved: true,
  approvedById: true,
  approvedAt: true,
});

export type InsertPayrollCalculation = z.infer<typeof insertPayrollCalculationSchema>;
export type PayrollCalculation = typeof payrollCalculations.$inferSelect;

// Payroll line items (detailed breakdown)
export const payrollLineItems = pgTable("payroll_line_items", {
  id: serial("id").primaryKey(),
  payrollCalculationId: integer("payroll_calculation_id").notNull().references(() => payrollCalculations.id),
  componentId: integer("component_id").notNull().references(() => salaryComponents.id),
  amount: integer("amount").notNull(), // In paise
  calculatedValue: integer("calculated_value"), // Original calculated amount before adjustments
  notes: text("notes"),
});

export const insertPayrollLineItemSchema = createInsertSchema(payrollLineItems).pick({
  payrollCalculationId: true,
  componentId: true,
  amount: true,
  calculatedValue: true,
  notes: true,
});

export type InsertPayrollLineItem = z.infer<typeof insertPayrollLineItemSchema>;
export type PayrollLineItem = typeof payrollLineItems.$inferSelect;

// Employee Loans Schema
export const loanStatusEnum = pgEnum('loan_status', ['active', 'completed', 'cancelled']);

export const employeeLoans = pgTable("employee_loans", {
  id: serial("id").primaryKey(),
  employeeId: integer("employee_id").notNull().references(() => users.id),
  loanType: text("loan_type").notNull(), // Personal, Emergency, Advance
  principalAmount: integer("principal_amount").notNull(), // In paise
  remainingAmount: integer("remaining_amount").notNull(), // In paise
  monthlyDeduction: integer("monthly_deduction").notNull(), // In paise
  startDate: timestamp("start_date").notNull(),
  endDate: timestamp("end_date"),
  status: loanStatusEnum("status").notNull().default('active'),
  interestRate: integer("interest_rate").default(0), // Percentage * 100 (5.5% = 550)
  approvedById: integer("approved_by_id").references(() => users.id),
  notes: text("notes"),
  createdAt: timestamp("created_at").defaultNow(),
});

export const insertEmployeeLoanSchema = createInsertSchema(employeeLoans).pick({
  employeeId: true,
  loanType: true,
  principalAmount: true,
  remainingAmount: true,
  monthlyDeduction: true,
  startDate: true,
  endDate: true,
  status: true,
  interestRate: true,
  approvedById: true,
  notes: true,
});

export type InsertEmployeeLoan = z.infer<typeof insertEmployeeLoanSchema>;
export type EmployeeLoan = typeof employeeLoans.$inferSelect;

// Tax Configuration Schema
export const taxSlabs = pgTable("tax_slabs", {
  id: serial("id").primaryKey(),
  financialYear: text("financial_year").notNull(), // e.g., "2024-25"
  minIncome: integer("min_income").notNull(), // In paise
  maxIncome: integer("max_income"), // In paise, null for unlimited
  taxRate: integer("tax_rate").notNull(), // Percentage * 100 (10% = 1000)
  cess: integer("cess").default(0), // Percentage * 100
  isActive: boolean("is_active").default(true),
  createdAt: timestamp("created_at").defaultNow(),
});

export const insertTaxSlabSchema = createInsertSchema(taxSlabs).pick({
  financialYear: true,
  minIncome: true,
  maxIncome: true,
  taxRate: true,
  cess: true,
  isActive: true,
});

export type InsertTaxSlab = z.infer<typeof insertTaxSlabSchema>;
export type TaxSlab = typeof taxSlabs.$inferSelect;

// Payslip Status enum
export const payslipStatusEnum = pgEnum('payslip_status', ['draft', 'generated', 'sent', 'viewed', 'downloaded']);

// Payslips Schema - Professional payslip generation and management
export const payslips = pgTable("payslips", {
  id: serial("id").primaryKey(),
  payrollCalculationId: integer("payroll_calculation_id").notNull().references(() => payrollCalculations.id),
  employeeId: integer("employee_id").notNull().references(() => users.id),
  payrunId: integer("payrun_id").notNull().references(() => payruns.id),
  payslipNumber: text("payslip_number").notNull().unique(), // e.g., "PS-2025-01-001"
  payPeriod: text("pay_period").notNull(), // e.g., "January 2025"
  status: payslipStatusEnum("status").notNull().default('draft'),
  generatedAt: timestamp("generated_at"),
  sentAt: timestamp("sent_at"),
  lastViewedAt: timestamp("last_viewed_at"),
  downloadCount: integer("download_count").default(0),
  pdfPath: text("pdf_path"), // Path to generated PDF file
  companyInfo: text("company_info"), // JSON string with company details
  employeeInfo: text("employee_info"), // JSON string with employee details at time of generation
  payslipData: text("payslip_data"), // JSON string with complete payslip data
  ytdData: text("ytd_data"), // JSON string with year-to-date calculations
  notes: text("notes"),
  isEmailSent: boolean("is_email_sent").default(false),
  emailSentAt: timestamp("email_sent_at"),
  createdById: integer("created_by_id").notNull().references(() => users.id),
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
});

export const insertPayslipSchema = createInsertSchema(payslips).pick({
  payrollCalculationId: true,
  employeeId: true,
  payrunId: true,
  payslipNumber: true,
  payPeriod: true,
  status: true,
  generatedAt: true,
  sentAt: true,
  lastViewedAt: true,
  downloadCount: true,
  pdfPath: true,
  companyInfo: true,
  employeeInfo: true,
  payslipData: true,
  ytdData: true,
  notes: true,
  isEmailSent: true,
  emailSentAt: true,
  createdById: true,
});

export type InsertPayslip = z.infer<typeof insertPayslipSchema>;
export type Payslip = typeof payslips.$inferSelect;

// Year-to-Date Summary Schema - For tracking YTD calculations
export const ytdSummaries = pgTable("ytd_summaries", {
  id: serial("id").primaryKey(),
  employeeId: integer("employee_id").notNull().references(() => users.id),
  financialYear: text("financial_year").notNull(), // e.g., "2024-25"
  lastUpdated: timestamp("last_updated").notNull(),
  totalGrossSalary: integer("total_gross_salary").default(0), // In paise
  totalNetSalary: integer("total_net_salary").default(0), // In paise
  totalDeductions: integer("total_deductions").default(0), // In paise
  totalTaxDeducted: integer("total_tax_deducted").default(0), // In paise
  totalPfContribution: integer("total_pf_contribution").default(0), // In paise
  totalBonuses: integer("total_bonuses").default(0), // In paise
  totalOvertimeAmount: integer("total_overtime_amount").default(0), // In paise
  totalOvertimeHours: integer("total_overtime_hours").default(0), // In hours * 100
  totalLeaveDays: integer("total_leave_days").default(0),
  totalWorkingDays: integer("total_working_days").default(0),
  monthlyBreakdown: text("monthly_breakdown"), // JSON array of monthly summaries
  componentBreakdown: text("component_breakdown"), // JSON object with component-wise totals
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
});

export const insertYtdSummarySchema = createInsertSchema(ytdSummaries).pick({
  employeeId: true,
  financialYear: true,
  lastUpdated: true,
  totalGrossSalary: true,
  totalNetSalary: true,
  totalDeductions: true,
  totalTaxDeducted: true,
  totalPfContribution: true,
  totalBonuses: true,
  totalOvertimeAmount: true,
  totalOvertimeHours: true,
  totalLeaveDays: true,
  totalWorkingDays: true,
  monthlyBreakdown: true,
  componentBreakdown: true,
});

export type InsertYtdSummary = z.infer<typeof insertYtdSummarySchema>;
export type YtdSummary = typeof ytdSummaries.$inferSelect;
