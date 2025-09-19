import { useState, useEffect } from "react";
import { useAuth } from "@/hooks/use-auth";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import { AppLayout } from "@/components/layout/app-layout";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Separator } from "@/components/ui/separator";
import { toast } from "@/hooks/use-toast";
import { format } from "date-fns";
import { 
  DollarSign, 
  Users, 
  TrendingUp, 
  TrendingDown, 
  FileText, 
  Calculator,
  PiggyBank,
  Shield,
  Briefcase,
  Edit,
  Save,
  X,
  CreditCard,
  CheckCircle,
  Clock,
  Receipt,
  Download,
  Plus,
  Play,
  Eye,
  Settings,
  Send,
  History,
  FileDown,
  Mail,
  Loader2
} from "lucide-react";
import { 
  User, 
  PaymentRecord, 
  Department, 
  Payrun, 
  SalaryComponent, 
  PayrollCalculation,
  PayrollLineItem,
  EmployeeLoan,
  TaxSlab,
  Payslip
} from "@shared/schema";
import * as XLSX from 'xlsx';

export default function PayrollPage() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  
  // State for payroll management
  const [selectedPayrun, setSelectedPayrun] = useState<number | null>(null);
  const [createPayrunDialog, setCreatePayrunDialog] = useState(false);
  const [payrunForm, setPayrunForm] = useState({
    name: '',
    type: 'monthly' as const,
    period: format(new Date(), 'yyyy-MM')
  });
  
  // State for payslip management
  const [selectedEmployee, setSelectedEmployee] = useState<number | null>(null);
  const [payslipViewDialog, setPayslipViewDialog] = useState(false);
  const [selectedPayslip, setSelectedPayslip] = useState<any>(null);
  
  // Current month for filtering
  const currentMonth = format(new Date(), 'MMM yyyy');
  
  // Fetch employees data
  const { data: employees = [] } = useQuery<User[]>({
    queryKey: ["/api/employees"],
  });

  // Fetch departments data
  const { data: departments = [] } = useQuery<Department[]>({
    queryKey: ["/api/departments"],
  });

  // Fetch payruns
  const { data: payruns = [] } = useQuery<Payrun[]>({
    queryKey: ["/api/payruns"],
  });

  // Fetch salary components
  const { data: salaryComponents = [] } = useQuery<SalaryComponent[]>({
    queryKey: ["/api/salary-components"],
  });

  // Fetch tax slabs
  const { data: taxSlabs = [] } = useQuery<TaxSlab[]>({
    queryKey: ["/api/tax-slabs"],
  });

  // Fetch payroll calculations for selected payrun
  const { data: payrollCalculations = [] } = useQuery<PayrollCalculation[]>({
    queryKey: ["/api/payroll-calculations/payrun", selectedPayrun],
    enabled: !!selectedPayrun,
    queryFn: async () => {
      const response = await fetch(`/api/payroll-calculations/payrun/${selectedPayrun}`, {
        credentials: "include",
      });
      if (!response.ok) throw new Error("Failed to fetch payroll calculations");
      return response.json();
    },
  });
  
  // Create payrun mutation
  const createPayrunMutation = useMutation({
    mutationFn: async (payrunData: typeof payrunForm) => {
      return apiRequest("/api/payruns", {
        method: "POST",
        body: JSON.stringify(payrunData),
      });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/payruns"] });
      setCreatePayrunDialog(false);
      setPayrunForm({
        name: '',
        type: 'monthly',
        period: format(new Date(), 'yyyy-MM')
      });
      toast({
        title: "Success",
        description: "Payrun created successfully",
      });
    },
    onError: (error) => {
      toast({
        title: "Error",
        description: "Failed to create payrun",
        variant: "destructive",
      });
    },
  });

  // Process payrun mutation
  const processPayrunMutation = useMutation({
    mutationFn: async (payrunId: number) => {
      const response = await fetch(`/api/payruns/${payrunId}/process`, {
        method: "POST",
        credentials: "include",
      });
      if (!response.ok) {
        const error = await response.json();
        throw new Error(error.message || "Failed to process payrun");
      }
      return response.json();
    },
    onSuccess: (data) => {
      queryClient.invalidateQueries({ queryKey: ["/api/payruns"] });
      queryClient.invalidateQueries({ queryKey: ["/api/payroll-calculations/payrun", selectedPayrun] });
      toast({
        title: "Success",
        description: `Payrun processed successfully. ${data.summary.processedEmployees} employees processed.`,
      });
    },
    onError: (error: any) => {
      toast({
        title: "Error",
        description: error.message || "Failed to process payrun",
        variant: "destructive",
      });
    },
  });

  // Fetch payslips for selected payrun
  const { data: payslips = [] } = useQuery<Payslip[]>({
    queryKey: ["/api/payslips/payrun", selectedPayrun],
    enabled: !!selectedPayrun,
    queryFn: async () => {
      const response = await fetch(`/api/payslips/payrun/${selectedPayrun}`, {
        credentials: "include",
      });
      if (!response.ok) throw new Error("Failed to fetch payslips");
      return response.json();
    },
  });

  // Generate payslip mutation
  const generatePayslipMutation = useMutation({
    mutationFn: async ({ payrollCalculationId, payrunId }: { payrollCalculationId: number; payrunId: number }) => {
      return apiRequest("/api/payslips/generate", {
        method: "POST",
        body: JSON.stringify({ payrollCalculationId, payrunId }),
      });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/payslips/payrun", selectedPayrun] });
      toast({
        title: "Success",
        description: "Payslip generated successfully",
      });
    },
    onError: (error: any) => {
      toast({
        title: "Error",
        description: error.message || "Failed to generate payslip",
        variant: "destructive",
      });
    },
  });

  // Generate bulk payslips mutation
  const generateBulkPayslipsMutation = useMutation({
    mutationFn: async (payrunId: number) => {
      return apiRequest("/api/payslips/generate-bulk", {
        method: "POST",
        body: JSON.stringify({ payrunId }),
      });
    },
    onSuccess: (data: any) => {
      queryClient.invalidateQueries({ queryKey: ["/api/payslips/payrun", selectedPayrun] });
      toast({
        title: "Success",
        description: `Generated ${data.success} payslips. ${data.errors} errors.`,
      });
    },
    onError: (error: any) => {
      toast({
        title: "Error",
        description: error.message || "Failed to generate payslips",
        variant: "destructive",
      });
    },
  });

  // Send payslip email mutation
  const sendPayslipEmailMutation = useMutation({
    mutationFn: async (payslipId: number) => {
      return apiRequest(`/api/payslips/${payslipId}/send-email`, {
        method: "POST",
      });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/payslips/payrun", selectedPayrun] });
      toast({
        title: "Success",
        description: "Payslip sent via email successfully",
      });
    },
    onError: (error: any) => {
      toast({
        title: "Error",
        description: error.message || "Failed to send payslip",
        variant: "destructive",
      });
    },
  });

  // Format currency
  const formatCurrency = (amount: number) => {
    return new Intl.NumberFormat('en-IN', {
      style: 'currency',
      currency: 'INR'
    }).format(amount / 100); // Convert from paise to rupees
  };

  // Calculate payroll summary
  const payrollSummary = {
    totalEmployees: employees.length,
    activeEmployees: employees.filter(emp => emp.isActive).length,
    totalPayroll: payrollCalculations.reduce((sum, calc) => sum + calc.netSalary, 0),
    avgSalary: payrollCalculations.length > 0 ? 
      payrollCalculations.reduce((sum, calc) => sum + calc.netSalary, 0) / payrollCalculations.length : 0,
    totalDeductions: payrollCalculations.reduce((sum, calc) => sum + calc.totalDeductions, 0),
    overtimeHours: payrollCalculations.reduce((sum, calc) => sum + (calc.overtimeHours || 0), 0),
    lossOfPayDays: payrollCalculations.reduce((sum, calc) => sum + (calc.lossOfPayDays || 0), 0)
  };

  // Get payrun status color
  const getPayrunStatusColor = (status: string) => {
    switch (status) {
      case 'draft': return 'bg-yellow-100 text-yellow-800';
      case 'processing': return 'bg-blue-100 text-blue-800';
      case 'completed': return 'bg-green-100 text-green-800';
      case 'cancelled': return 'bg-red-100 text-red-800';
      default: return 'bg-gray-100 text-gray-800';
    }
  };

  // Export payroll data to Excel
  const exportToExcel = () => {
    if (payrollCalculations.length === 0) {
      toast({
        title: "No Data",
        description: "No payroll data to export",
        variant: "destructive",
      });
      return;
    }

    const exportData = payrollCalculations.map(calc => {
      const employee = employees.find(emp => emp.id === calc.employeeId);
      const department = departments.find(dept => dept.id === employee?.departmentId);
      
      return {
        'Employee ID': employee?.employeeId || '',
        'Employee Name': `${employee?.firstName} ${employee?.lastName}`,
        'Department': department?.name || '',
        'Position': employee?.position || '',
        'Basic Salary': formatCurrency(calc.basicSalary),
        'Gross Salary': formatCurrency(calc.grossSalary),
        'Total Deductions': formatCurrency(calc.totalDeductions),
        'Net Salary': formatCurrency(calc.netSalary),
        'Working Days': calc.workingDays,
        'Paid Leave Days': calc.paidLeaveDays || 0,
        'Unpaid Leave Days': calc.unpaidLeaveDays || 0,
        'Loss of Pay Days': calc.lossOfPayDays || 0,
        'Overtime Hours': calc.overtimeHours || 0,
        'Overtime Amount': formatCurrency(calc.overtimeAmount || 0),
      };
    });

    const ws = XLSX.utils.json_to_sheet(exportData);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Payroll Data");

    const selectedPayrunData = payruns.find(p => p.id === selectedPayrun);
    const fileName = `Payroll_${selectedPayrunData?.name || currentMonth}_${format(new Date(), 'yyyy-MM-dd')}.xlsx`;
    
    XLSX.writeFile(wb, fileName);
    
    toast({
      title: "Export Successful",
      description: `Payroll data exported to ${fileName}`,
    });
  };

  return (
    <AppLayout 
      title="Payroll Management" 
      description="Manage employee payroll, salary calculations, and payrun processing"
      data-testid="payroll-page"
    >
      <div className="space-y-6">
        {/* Summary Cards */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
          <Card data-testid="card-total-employees">
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">Total Employees</CardTitle>
              <Users className="h-4 w-4 text-muted-foreground" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold">{payrollSummary.totalEmployees}</div>
              <p className="text-xs text-muted-foreground">
                {payrollSummary.activeEmployees} active
              </p>
            </CardContent>
          </Card>

          <Card data-testid="card-total-payroll">
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">Total Payroll</CardTitle>
              <DollarSign className="h-4 w-4 text-muted-foreground" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold">{formatCurrency(payrollSummary.totalPayroll)}</div>
              <p className="text-xs text-muted-foreground">
                Current month
              </p>
            </CardContent>
          </Card>

          <Card data-testid="card-average-salary">
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">Average Salary</CardTitle>
              <TrendingUp className="h-4 w-4 text-muted-foreground" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold">{formatCurrency(payrollSummary.avgSalary)}</div>
              <p className="text-xs text-muted-foreground">
                Per employee
              </p>
            </CardContent>
          </Card>

          <Card data-testid="card-total-deductions">
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">Total Deductions</CardTitle>
              <TrendingDown className="h-4 w-4 text-muted-foreground" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold">{formatCurrency(payrollSummary.totalDeductions)}</div>
              <p className="text-xs text-muted-foreground">
                Including taxes
              </p>
            </CardContent>
          </Card>
        </div>

        <Tabs defaultValue="payruns" className="space-y-4">
          <TabsList>
            <TabsTrigger value="payruns">Payruns</TabsTrigger>
            <TabsTrigger value="calculations">Payroll Calculations</TabsTrigger>
            <TabsTrigger value="payslips">Payslips</TabsTrigger>
            <TabsTrigger value="components">Salary Components</TabsTrigger>
            <TabsTrigger value="settings">Settings</TabsTrigger>
          </TabsList>

          {/* Payruns Tab */}
          <TabsContent value="payruns" className="space-y-4">
            <div className="flex justify-between items-center">
              <div>
                <h3 className="text-lg font-medium">Payrun Management</h3>
                <p className="text-sm text-muted-foreground">
                  Create and manage payroll runs for different periods
                </p>
              </div>
              <Button 
                onClick={() => setCreatePayrunDialog(true)}
                data-testid="button-create-payrun"
              >
                <Plus className="w-4 h-4 mr-2" />
                Create Payrun
              </Button>
            </div>

            <Card>
              <CardHeader>
                <CardTitle>Recent Payruns</CardTitle>
              </CardHeader>
              <CardContent>
                <div className="space-y-4">
                  {payruns.length === 0 ? (
                    <div className="text-center py-8 text-muted-foreground">
                      <Calculator className="w-12 h-12 mx-auto mb-4 opacity-50" />
                      <p>No payruns created yet</p>
                      <p className="text-sm">Create your first payrun to get started</p>
                    </div>
                  ) : (
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead>Name</TableHead>
                          <TableHead>Period</TableHead>
                          <TableHead>Type</TableHead>
                          <TableHead>Status</TableHead>
                          <TableHead>Employees</TableHead>
                          <TableHead>Total Amount</TableHead>
                          <TableHead>Actions</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {payruns.map((payrun) => (
                          <TableRow key={payrun.id}>
                            <TableCell className="font-medium">{payrun.name}</TableCell>
                            <TableCell>{payrun.period}</TableCell>
                            <TableCell className="capitalize">{payrun.type}</TableCell>
                            <TableCell>
                              <Badge className={getPayrunStatusColor(payrun.status)}>
                                {payrun.status}
                              </Badge>
                            </TableCell>
                            <TableCell>
                              {payrun.processedEmployees || 0} / {payrun.totalEmployees || 0}
                            </TableCell>
                            <TableCell>
                              {formatCurrency(payrun.totalAmount || 0)}
                            </TableCell>
                            <TableCell>
                              <div className="flex space-x-2">
                                <Button 
                                  size="sm" 
                                  variant="outline"
                                  onClick={() => setSelectedPayrun(payrun.id)}
                                  data-testid={`button-view-payrun-${payrun.id}`}
                                >
                                  <Eye className="w-4 h-4" />
                                </Button>
                                {payrun.status === 'draft' && (
                                  <Button 
                                    size="sm" 
                                    onClick={() => processPayrunMutation.mutate(payrun.id)}
                                    disabled={processPayrunMutation.isPending}
                                    data-testid={`button-process-payrun-${payrun.id}`}
                                  >
                                    <Play className="w-4 h-4" />
                                  </Button>
                                )}
                              </div>
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  )}
                </div>
              </CardContent>
            </Card>
          </TabsContent>

          {/* Payroll Calculations Tab */}
          <TabsContent value="calculations" className="space-y-4">
            <div className="flex justify-between items-center">
              <div>
                <h3 className="text-lg font-medium">Payroll Calculations</h3>
                <p className="text-sm text-muted-foreground">
                  View detailed salary calculations for employees
                </p>
              </div>
              <div className="flex space-x-2">
                <Select value={selectedPayrun?.toString() || ""} onValueChange={(value) => setSelectedPayrun(parseInt(value))}>
                  <SelectTrigger className="w-48">
                    <SelectValue placeholder="Select payrun" />
                  </SelectTrigger>
                  <SelectContent>
                    {payruns.map(payrun => (
                      <SelectItem key={payrun.id} value={payrun.id.toString()}>
                        {payrun.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <Button 
                  onClick={exportToExcel}
                  disabled={payrollCalculations.length === 0}
                  variant="outline"
                  data-testid="button-export-excel"
                >
                  <Download className="w-4 h-4 mr-2" />
                  Export
                </Button>
              </div>
            </div>

            {selectedPayrun ? (
              <Card>
                <CardHeader>
                  <CardTitle>
                    Payroll Details - {payruns.find(p => p.id === selectedPayrun)?.name}
                  </CardTitle>
                  <CardDescription>
                    Detailed salary breakdown for all employees
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  {payrollCalculations.length === 0 ? (
                    <div className="text-center py-8 text-muted-foreground">
                      <FileText className="w-12 h-12 mx-auto mb-4 opacity-50" />
                      <p>No calculations found for this payrun</p>
                      <p className="text-sm">Process the payrun to generate calculations</p>
                    </div>
                  ) : (
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead>Employee</TableHead>
                          <TableHead>Department</TableHead>
                          <TableHead>Basic Salary</TableHead>
                          <TableHead>Gross Salary</TableHead>
                          <TableHead>Deductions</TableHead>
                          <TableHead>Net Salary</TableHead>
                          <TableHead>Working Days</TableHead>
                          <TableHead>Status</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {payrollCalculations.map((calculation) => {
                          const employee = employees.find(emp => emp.id === calculation.employeeId);
                          const department = departments.find(dept => dept.id === employee?.departmentId);
                          
                          return (
                            <TableRow key={calculation.id}>
                              <TableCell>
                                <div>
                                  <div className="font-medium">
                                    {employee?.firstName} {employee?.lastName}
                                  </div>
                                  <div className="text-sm text-muted-foreground">
                                    {employee?.employeeId}
                                  </div>
                                </div>
                              </TableCell>
                              <TableCell>{department?.name}</TableCell>
                              <TableCell>{formatCurrency(calculation.basicSalary)}</TableCell>
                              <TableCell>{formatCurrency(calculation.grossSalary)}</TableCell>
                              <TableCell className="text-red-600">
                                -{formatCurrency(calculation.totalDeductions)}
                              </TableCell>
                              <TableCell className="font-medium text-green-600">
                                {formatCurrency(calculation.netSalary)}
                              </TableCell>
                              <TableCell>
                                <div className="text-sm">
                                  <div>{calculation.workingDays} days</div>
                                  {calculation.lossOfPayDays > 0 && (
                                    <div className="text-red-600">
                                      -{calculation.lossOfPayDays} LOP
                                    </div>
                                  )}
                                </div>
                              </TableCell>
                              <TableCell>
                                <Badge variant={calculation.isApproved ? "default" : "secondary"}>
                                  {calculation.isApproved ? "Approved" : "Pending"}
                                </Badge>
                              </TableCell>
                            </TableRow>
                          );
                        })}
                      </TableBody>
                    </Table>
                  )}
                </CardContent>
              </Card>
            ) : (
              <Card>
                <CardContent className="flex items-center justify-center py-8">
                  <div className="text-center text-muted-foreground">
                    <Calculator className="w-12 h-12 mx-auto mb-4 opacity-50" />
                    <p>Select a payrun to view calculations</p>
                  </div>
                </CardContent>
              </Card>
            )}
          </TabsContent>

          {/* Payslips Tab */}
          <TabsContent value="payslips" className="space-y-4">
            <div className="flex justify-between items-center">
              <div>
                <h3 className="text-lg font-medium">Payslip Management</h3>
                <p className="text-sm text-muted-foreground">
                  Generate, view, and manage employee payslips with professional PDF output
                </p>
              </div>
              <div className="flex space-x-2">
                <Select value={selectedPayrun?.toString() || ""} onValueChange={(value) => setSelectedPayrun(parseInt(value))}>
                  <SelectTrigger className="w-48">
                    <SelectValue placeholder="Select payrun" />
                  </SelectTrigger>
                  <SelectContent>
                    {payruns.map(payrun => (
                      <SelectItem key={payrun.id} value={payrun.id.toString()}>
                        {payrun.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                {selectedPayrun && payrollCalculations.length > 0 && (
                  <Button 
                    onClick={() => generateBulkPayslipsMutation.mutate(selectedPayrun)}
                    disabled={generateBulkPayslipsMutation.isPending}
                    data-testid="button-generate-bulk-payslips"
                  >
                    {generateBulkPayslipsMutation.isPending ? (
                      <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                    ) : (
                      <Receipt className="w-4 h-4 mr-2" />
                    )}
                    Generate All Payslips
                  </Button>
                )}
              </div>
            </div>

            {selectedPayrun ? (
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                {/* Payroll Calculations with Payslip Actions */}
                <div className="lg:col-span-2">
                  <Card>
                    <CardHeader>
                      <CardTitle>Employee Calculations</CardTitle>
                      <CardDescription>
                        Generate payslips for individual employees or view existing payslips
                      </CardDescription>
                    </CardHeader>
                    <CardContent>
                      {payrollCalculations.length === 0 ? (
                        <div className="text-center py-8 text-muted-foreground">
                          <FileText className="w-12 h-12 mx-auto mb-4 opacity-50" />
                          <p>No calculations found</p>
                          <p className="text-sm">Process the payrun first to generate calculations</p>
                        </div>
                      ) : (
                        <Table>
                          <TableHeader>
                            <TableRow>
                              <TableHead>Employee</TableHead>
                              <TableHead>Net Salary</TableHead>
                              <TableHead>Payslip Status</TableHead>
                              <TableHead>Actions</TableHead>
                            </TableRow>
                          </TableHeader>
                          <TableBody>
                            {payrollCalculations.map((calculation) => {
                              const employee = employees.find(emp => emp.id === calculation.employeeId);
                              const department = departments.find(dept => dept.id === employee?.departmentId);
                              const payslip = payslips.find(ps => ps.payrollCalculationId === calculation.id);
                              
                              return (
                                <TableRow key={calculation.id}>
                                  <TableCell>
                                    <div>
                                      <div className="font-medium">
                                        {employee?.firstName} {employee?.lastName}
                                      </div>
                                      <div className="text-sm text-muted-foreground">
                                        {department?.name || 'Unassigned'}
                                      </div>
                                    </div>
                                  </TableCell>
                                  <TableCell>
                                    <div className="font-medium">
                                      {formatCurrency(calculation.netSalary)}
                                    </div>
                                  </TableCell>
                                  <TableCell>
                                    {payslip ? (
                                      <div className="flex flex-col space-y-1">
                                        <Badge variant={
                                          payslip.status === 'generated' ? 'default' :
                                          payslip.status === 'sent' ? 'secondary' :
                                          payslip.status === 'viewed' ? 'outline' :
                                          'destructive'
                                        }>
                                          {payslip.status}
                                        </Badge>
                                        <div className="text-xs text-muted-foreground">
                                          {payslip.payslipNumber}
                                        </div>
                                      </div>
                                    ) : (
                                      <Badge variant="outline">Not Generated</Badge>
                                    )}
                                  </TableCell>
                                  <TableCell>
                                    <div className="flex space-x-2">
                                      {payslip ? (
                                        <>
                                          <Button 
                                            size="sm" 
                                            variant="outline"
                                            onClick={() => window.open(`/api/payslips/${payslip.id}/download`, '_blank')}
                                            data-testid={`button-download-payslip-${payslip.id}`}
                                          >
                                            <FileDown className="w-4 h-4" />
                                          </Button>
                                          <Button 
                                            size="sm" 
                                            variant="outline"
                                            onClick={() => sendPayslipEmailMutation.mutate(payslip.id)}
                                            disabled={sendPayslipEmailMutation.isPending}
                                            data-testid={`button-email-payslip-${payslip.id}`}
                                          >
                                            {sendPayslipEmailMutation.isPending ? (
                                              <Loader2 className="w-4 h-4 animate-spin" />
                                            ) : (
                                              <Mail className="w-4 h-4" />
                                            )}
                                          </Button>
                                        </>
                                      ) : (
                                        <Button 
                                          size="sm"
                                          onClick={() => generatePayslipMutation.mutate({
                                            payrollCalculationId: calculation.id,
                                            payrunId: selectedPayrun
                                          })}
                                          disabled={generatePayslipMutation.isPending}
                                          data-testid={`button-generate-payslip-${calculation.id}`}
                                        >
                                          {generatePayslipMutation.isPending ? (
                                            <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                                          ) : (
                                            <Receipt className="w-4 h-4 mr-2" />
                                          )}
                                          Generate
                                        </Button>
                                      )}
                                    </div>
                                  </TableCell>
                                </TableRow>
                              );
                            })}
                          </TableBody>
                        </Table>
                      )}
                    </CardContent>
                  </Card>
                </div>

                {/* Payslip Summary */}
                <div>
                  <Card>
                    <CardHeader>
                      <CardTitle>Payslip Summary</CardTitle>
                    </CardHeader>
                    <CardContent>
                      <div className="space-y-4">
                        <div className="flex justify-between">
                          <span className="text-sm text-muted-foreground">Total Employees</span>
                          <span className="font-medium">{payrollCalculations.length}</span>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-sm text-muted-foreground">Payslips Generated</span>
                          <span className="font-medium">{payslips.length}</span>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-sm text-muted-foreground">Payslips Sent</span>
                          <span className="font-medium">
                            {payslips.filter(ps => ps.status === 'sent').length}
                          </span>
                        </div>
                        <Separator />
                        <div className="space-y-2">
                          <div className="text-sm font-medium">Generation Progress</div>
                          <Progress 
                            value={payrollCalculations.length > 0 ? (payslips.length / payrollCalculations.length) * 100 : 0} 
                            className="h-2" 
                          />
                          <div className="text-xs text-muted-foreground">
                            {payslips.length} of {payrollCalculations.length} generated
                          </div>
                        </div>
                      </div>
                    </CardContent>
                  </Card>

                  {/* Payslip History */}
                  <Card className="mt-4">
                    <CardHeader>
                      <CardTitle className="flex items-center">
                        <History className="w-4 h-4 mr-2" />
                        Recent Payslips
                      </CardTitle>
                    </CardHeader>
                    <CardContent>
                      <div className="space-y-3">
                        {payslips.slice(0, 5).map(payslip => {
                          const employee = employees.find(emp => emp.id === payslip.employeeId);
                          return (
                            <div key={payslip.id} className="flex items-center justify-between p-3 bg-muted/50 rounded-lg">
                              <div>
                                <div className="text-sm font-medium">
                                  {employee?.firstName} {employee?.lastName}
                                </div>
                                <div className="text-xs text-muted-foreground">
                                  {payslip.payslipNumber}
                                </div>
                              </div>
                              <div className="flex items-center space-x-2">
                                <Badge variant="outline" className="text-xs">
                                  {payslip.status}
                                </Badge>
                                <Button 
                                  size="sm" 
                                  variant="ghost"
                                  onClick={() => window.open(`/api/payslips/${payslip.id}/download`, '_blank')}
                                >
                                  <FileDown className="w-3 h-3" />
                                </Button>
                              </div>
                            </div>
                          );
                        })}
                        
                        {payslips.length === 0 && (
                          <div className="text-center py-4 text-muted-foreground">
                            <Receipt className="w-8 h-8 mx-auto mb-2 opacity-50" />
                            <p className="text-sm">No payslips generated yet</p>
                          </div>
                        )}
                      </div>
                    </CardContent>
                  </Card>
                </div>
              </div>
            ) : (
              <Card>
                <CardContent className="flex items-center justify-center py-8">
                  <div className="text-center text-muted-foreground">
                    <Receipt className="w-12 h-12 mx-auto mb-4 opacity-50" />
                    <p>Select a payrun to manage payslips</p>
                  </div>
                </CardContent>
              </Card>
            )}
          </TabsContent>

          {/* Salary Components Tab */}
          <TabsContent value="components" className="space-y-4">
            <div className="flex justify-between items-center">
              <div>
                <h3 className="text-lg font-medium">Salary Components</h3>
                <p className="text-sm text-muted-foreground">
                  Configure salary components like allowances, deductions, and benefits
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              {/* Allowances */}
              <Card>
                <CardHeader>
                  <CardTitle className="flex items-center">
                    <TrendingUp className="w-5 h-5 mr-2 text-green-600" />
                    Allowances
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <div className="space-y-3">
                    {salaryComponents
                      .filter(comp => comp.type === 'allowance' && comp.isActive)
                      .map(component => (
                        <div key={component.id} className="flex justify-between items-center p-3 bg-green-50 rounded-lg">
                          <div>
                            <div className="font-medium">{component.name}</div>
                            <div className="text-sm text-muted-foreground">
                              {component.isPercentage 
                                ? `${component.defaultValue / 100}%` 
                                : formatCurrency(component.defaultValue)
                              }
                            </div>
                          </div>
                          <Badge variant="outline">
                            {component.isMandatory ? "Mandatory" : "Optional"}
                          </Badge>
                        </div>
                      ))}
                  </div>
                </CardContent>
              </Card>

              {/* Deductions */}
              <Card>
                <CardHeader>
                  <CardTitle className="flex items-center">
                    <TrendingDown className="w-5 h-5 mr-2 text-red-600" />
                    Deductions
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <div className="space-y-3">
                    {salaryComponents
                      .filter(comp => comp.type === 'deduction' && comp.isActive)
                      .map(component => (
                        <div key={component.id} className="flex justify-between items-center p-3 bg-red-50 rounded-lg">
                          <div>
                            <div className="font-medium">{component.name}</div>
                            <div className="text-sm text-muted-foreground">
                              {component.isPercentage 
                                ? `${component.defaultValue / 100}%` 
                                : formatCurrency(component.defaultValue)
                              }
                            </div>
                          </div>
                          <Badge variant="outline">
                            {component.isMandatory ? "Mandatory" : "Optional"}
                          </Badge>
                        </div>
                      ))}
                  </div>
                </CardContent>
              </Card>

              {/* Benefits */}
              <Card>
                <CardHeader>
                  <CardTitle className="flex items-center">
                    <Shield className="w-5 h-5 mr-2 text-blue-600" />
                    Benefits
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <div className="space-y-3">
                    {salaryComponents
                      .filter(comp => comp.type === 'benefit' && comp.isActive)
                      .map(component => (
                        <div key={component.id} className="flex justify-between items-center p-3 bg-blue-50 rounded-lg">
                          <div>
                            <div className="font-medium">{component.name}</div>
                            <div className="text-sm text-muted-foreground">
                              {component.isPercentage 
                                ? `${component.defaultValue / 100}%` 
                                : formatCurrency(component.defaultValue)
                              }
                            </div>
                          </div>
                          <Badge variant="outline">
                            {component.isMandatory ? "Mandatory" : "Optional"}
                          </Badge>
                        </div>
                      ))}
                  </div>
                </CardContent>
              </Card>
            </div>
          </TabsContent>

          {/* Settings Tab */}
          <TabsContent value="settings" className="space-y-4">
            <div className="flex justify-between items-center">
              <div>
                <h3 className="text-lg font-medium">Payroll Settings</h3>
                <p className="text-sm text-muted-foreground">
                  Configure tax slabs, working days, and other payroll settings
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              {/* Tax Configuration */}
              <Card>
                <CardHeader>
                  <CardTitle className="flex items-center">
                    <Receipt className="w-5 h-5 mr-2" />
                    Tax Slabs (FY 2024-25)
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <div className="space-y-3">
                    {taxSlabs
                      .filter(slab => slab.isActive)
                      .sort((a, b) => a.minIncome - b.minIncome)
                      .map(slab => (
                        <div key={slab.id} className="flex justify-between items-center p-3 bg-gray-50 rounded-lg">
                          <div>
                            <div className="font-medium">
                              {formatCurrency(slab.minIncome)} - {slab.maxIncome ? formatCurrency(slab.maxIncome) : 'Above'}
                            </div>
                            <div className="text-sm text-muted-foreground">
                              Tax Rate: {slab.taxRate / 100}% + {slab.cess / 100}% cess
                            </div>
                          </div>
                        </div>
                      ))}
                  </div>
                </CardContent>
              </Card>

              {/* Payroll Stats */}
              <Card>
                <CardHeader>
                  <CardTitle className="flex items-center">
                    <PiggyBank className="w-5 h-5 mr-2" />
                    Payroll Statistics
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <div className="space-y-4">
                    <div className="flex justify-between">
                      <span className="text-sm font-medium">Total Overtime Hours</span>
                      <span className="text-sm">{payrollSummary.overtimeHours} hrs</span>
                    </div>
                    <Separator />
                    <div className="flex justify-between">
                      <span className="text-sm font-medium">Total LOP Days</span>
                      <span className="text-sm text-red-600">{payrollSummary.lossOfPayDays} days</span>
                    </div>
                    <Separator />
                    <div className="flex justify-between">
                      <span className="text-sm font-medium">Active Components</span>
                      <span className="text-sm">{salaryComponents.filter(c => c.isActive).length}</span>
                    </div>
                    <Separator />
                    <div className="flex justify-between">
                      <span className="text-sm font-medium">Current Tax Slabs</span>
                      <span className="text-sm">{taxSlabs.filter(t => t.isActive).length}</span>
                    </div>
                  </div>
                </CardContent>
              </Card>
            </div>
          </TabsContent>
        </Tabs>

        {/* Create Payrun Dialog */}
        <Dialog open={createPayrunDialog} onOpenChange={setCreatePayrunDialog}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Create New Payrun</DialogTitle>
              <DialogDescription>
                Set up a new payroll run for processing employee salaries
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-4">
              <div>
                <Label htmlFor="payrun-name">Payrun Name</Label>
                <Input
                  id="payrun-name"
                  value={payrunForm.name}
                  onChange={(e) => setPayrunForm(prev => ({ ...prev, name: e.target.value }))}
                  placeholder="e.g., January 2025 Salary"
                />
              </div>
              <div>
                <Label htmlFor="payrun-period">Period (YYYY-MM)</Label>
                <Input
                  id="payrun-period"
                  type="month"
                  value={payrunForm.period}
                  onChange={(e) => setPayrunForm(prev => ({ ...prev, period: e.target.value }))}
                />
              </div>
              <div>
                <Label htmlFor="payrun-type">Type</Label>
                <Select value={payrunForm.type} onValueChange={(value) => setPayrunForm(prev => ({ ...prev, type: value as any }))}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="monthly">Monthly</SelectItem>
                    <SelectItem value="weekly">Weekly</SelectItem>
                    <SelectItem value="biweekly">Bi-weekly</SelectItem>
                    <SelectItem value="bonus">Bonus</SelectItem>
                    <SelectItem value="arrears">Arrears</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={() => setCreatePayrunDialog(false)}>
                Cancel
              </Button>
              <Button 
                onClick={() => createPayrunMutation.mutate(payrunForm)}
                disabled={createPayrunMutation.isPending || !payrunForm.name}
              >
                {createPayrunMutation.isPending ? "Creating..." : "Create Payrun"}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </div>
    </AppLayout>
  );
}