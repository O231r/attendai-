'use client';

/**
 * Client-side demo screens.
 *
 * Each component reads the local demo store (via `useDemo`)
 * and renders the same view the live data would render, so
 * demo and live share 100% of the UI code. Server pages
 * wrap these in <DemoScreen>.
 */
import { useLocale } from 'next-intl';
import { useDemo } from '@/lib/demo/context';
import {
  selectDemoAi,
  selectDemoBills,
  selectDemoBranches,
  selectDemoCompanyContracts,
  selectDemoCompanyLeaves,
  selectDemoCompanyTodayData,
  selectDemoEmployees,
  selectDemoMyAttendance,
  selectDemoMyContracts,
  selectDemoMyLeaves,
  selectDemoMyPayslips,
  selectDemoMyTodayData,
  selectDemoNotifications,
  selectDemoShiftAssignments,
  selectDemoShifts,
} from '@/lib/data/demo';
import { AiFlagsView } from '@/components/ai/AiFlagsView';
import { EmployeeHomeView } from '@/components/home/EmployeeHomeView';
import { ManagerDashboardView } from '@/components/dashboard/ManagerDashboardView';
import { AttendanceHistoryView } from '@/components/attendance/AttendanceHistoryView';
import { AttendanceAdminView } from '@/components/attendance/AttendanceAdminView';
import { LeavesView } from '@/components/leaves/LeavesView';
import { ManagerLeavesView } from '@/components/leaves/ManagerLeavesView';
import { MyShiftsView } from '@/components/shifts/MyShiftsView';
import { ManagerShiftsView } from '@/components/shifts/ManagerShiftsView';
import { NotificationsView } from '@/components/notifications/NotificationsView';
import { ProfileView } from '@/components/profile/ProfileView';
import { EmployeesView } from '@/components/employees/EmployeesView';
import { ContractsView } from '@/components/contracts/ContractsView';
import { FinanceView } from '@/components/finance/FinanceView';
import { PayrollLedger } from '@/components/finance/PayrollLedger';
import { PayrollView } from '@/components/payroll/PayrollView';
import { ReportsView } from '@/components/reports/ReportsView';
import { SettingsView } from '@/components/settings/SettingsView';
import { startOfWeekIso } from '@/lib/shifts/rules';
import { todayInZone } from '@/lib/dates';

/** Throws if used outside a mounted demo — guards misuse. */
function useDemoState() {
  const { demo, mounted } = useDemo();
  if (!mounted || !demo) {
    throw new Error('Demo screen rendered without a demo store');
  }
  return demo;
}

export function DemoEmployeeHome() {
  const state = useDemoState();
  return (
    <EmployeeHomeView mode="demo" data={selectDemoMyTodayData(state)} />
  );
}

export function DemoManagerDashboard({ locale }: { locale: string }) {
  const data = selectDemoCompanyTodayData(useDemoState());
  return <ManagerDashboardView mode="demo" data={data} locale={locale} />;
}

export function DemoMyAttendance() {
  const locale = useLocale();
  return (
    <AttendanceHistoryView
      logs={selectDemoMyAttendance(useDemoState())}
      locale={locale}
    />
  );
}

export function DemoMyLeaves() {
  const locale = useLocale();
  const state = useDemoState();
  return (
    <LeavesView
      mode="demo"
      leaves={selectDemoMyLeaves(state)}
      locale={locale}
      balance={state.profile.leave_balance}
      employeeId={state.profile.id}
      hireDate={state.profile.hire_date}
    />
  );
}

export function DemoMyShifts() {
  const locale = useLocale();
  const state = useDemoState();
  return (
    <MyShiftsView
      assignments={selectDemoShiftAssignments(state).filter(
        (assignment) => assignment.employee_id === state.profile.id
      )}
      shifts={selectDemoShifts(state)}
      locale={locale}
    />
  );
}

export function DemoMyProfile() {
  const locale = useLocale();
  const state = useDemoState();
  return (
    <ProfileView
      mode="demo"
      profile={state.profile}
      contracts={selectDemoMyContracts(state)}
      payslips={selectDemoMyPayslips(state)}
      locale={locale}
      companyName={state.company.name}
      companyNameAr={state.company.name_ar}
    />
  );
}

export function DemoMyEmployees() {
  const state = useDemoState();
  return (
    <EmployeesView
      employees={selectDemoEmployees(state)}
      mode="demo"
      viewerRole={state.role}
    />
  );
}

export function DemoCompanyAttendance() {
  const locale = useLocale();
  const state = useDemoState();
  const today = todayInZone();
  const empById = new Map(state.employees.map((e) => [e.id, e]));
  const logs = [...state.attendance]
    .sort((a, b) => b.work_date.localeCompare(a.work_date))
    .map((log) => ({
      ...log,
      employee: empById.get(log.employee_id) ?? null,
    }));
  return (
    <AttendanceAdminView
      mode="demo"
      logs={logs}
      employees={state.employees}
      locale={locale}
      initialFrom={today}
      initialTo={today}
    />
  );
}

export function DemoCompanyLeaves() {
  const locale = useLocale();
  const state = useDemoState();
  return (
    <ManagerLeavesView
      mode="demo"
      leaves={selectDemoCompanyLeaves(state)}
      employees={state.employees}
      locale={locale}
    />
  );
}

export function DemoCompanyContracts() {
  const locale = useLocale();
  const state = useDemoState();
  return (
    <ContractsView
      mode="demo"
      serverContracts={selectDemoCompanyContracts(state)}
      locale={locale}
      serverEmployees={state.employees}
    />
  );
}

export function DemoManagerShifts() {
  const state = useDemoState();
  return (
    <ManagerShiftsView
      employees={state.employees}
      shifts={selectDemoShifts(state)}
      assignments={selectDemoShiftAssignments(state)}
      leaves={state.leaves}
      branches={selectDemoBranches(state)}
      initialWeekStart={startOfWeekIso(todayInZone())}
      weekendDays={state.company.weekend_days ?? [5, 6]}
    />
  );
}

export function DemoMyNotifications() {
  const state = useDemoState();
  return (
    <NotificationsView
      notifications={selectDemoNotifications(state)}
      employeeNames={Object.fromEntries(
        state.employees.map((employee) => [
          employee.id,
          employee.full_name ?? employee.email ?? 'Employee',
        ])
      )}
    />
  );
}

export function DemoCompanyNotifications() {
  const state = useDemoState();
  return (
    <NotificationsView
      notifications={selectDemoNotifications(state)}
      employeeNames={Object.fromEntries(
        state.employees.map((employee) => [
          employee.id,
          employee.full_name ?? employee.email ?? 'Employee',
        ])
      )}
      managerView
    />
  );
}

export function DemoPayroll() {
  const locale = useLocale();
  const state = useDemoState();
  return (
    <PayrollView
      mode="demo"
      employees={state.employees}
      logs={state.attendance}
      leaves={state.leaves}
      payslips={state.payslips}
      weekendDays={state.company.weekend_days ?? [5, 6]}
      companyName={state.company.name}
      companyNameAr={state.company.name_ar}
      locale={locale}
    />
  );
}

export function DemoReports() {
  const locale = useLocale();
  const state = useDemoState();
  return (
    <ReportsView
      mode="demo"
      employees={state.employees}
      logs={state.attendance}
      leaves={state.leaves}
      contracts={state.contracts}
      payslips={state.payslips}
      weekendDays={state.company.weekend_days ?? [5, 6]}
      companyName={state.company.name}
      locale={locale}
    />
  );
}

export function DemoCompanyFinance() {
  const locale = useLocale();
  const state = useDemoState();
  return (
    <>
      <FinanceView
        mode="demo"
        bills={selectDemoBills(state)}
        locale={locale}
      />
      <div className="mt-8">
        <PayrollLedger
          accounts={state.accounts}
          journal={state.journal}
          locale={locale}
        />
      </div>
    </>
  );
}

export function DemoCompanySettings() {
  const state = useDemoState();
  return (
    <SettingsView
      mode="demo"
      company={state.company}
      branches={selectDemoBranches(state)}
    />
  );
}
export function DemoAiFlags() {
  const state = useDemoState();
  const locale = useLocale();
  const ai = selectDemoAi(state);
  return (
    <AiFlagsView
      mode="demo"
      flags={ai.flags}
      settings={ai.settings}
      audit={ai.audit}
      employeeNames={ai.employeeNames}
      locale={locale}
    />
  );
}
