import { createRouter, createWebHistory } from 'vue-router'
import './meta'

// Route params must be opaque IDs (ULIDs) only: never names, ID numbers or health data.
const router = createRouter({
  history: createWebHistory(import.meta.env.BASE_URL),
  routes: [
    {
      path: '/welcome',
      name: 'welcome',
      component: () => import('@/features/welcome/WelcomeView.vue'),
      meta: { public: true },
    },
    {
      path: '/login',
      name: 'login',
      component: () => import('@/features/auth/LoginView.vue'),
      meta: { public: true },
    },
    // Public patient site (no sign-in). No reference, phone or token ever goes in these URLs.
    {
      path: '/book',
      name: 'public-book',
      component: () => import('@/features/public-booking/BookView.vue'),
      meta: { public: true, layout: 'patient' },
    },
    {
      path: '/my-booking',
      name: 'public-manage',
      component: () => import('@/features/public-booking/ManageBookingView.vue'),
      meta: { public: true, layout: 'patient' },
    },
    {
      path: '/',
      name: 'home',
      component: () => import('@/features/home/HomeView.vue'),
    },
    {
      path: '/account',
      name: 'account',
      component: () => import('@/features/account/AccountView.vue'),
    },
    {
      path: '/reception',
      name: 'reception',
      component: () => import('@/features/reception/ReceptionBoardView.vue'),
      meta: { permission: 'appointments.view' },
    },
    {
      path: '/appointments/new',
      name: 'appointment-new',
      component: () => import('@/features/appointments/BookAppointmentView.vue'),
      meta: { permission: 'appointments.create' },
    },
    {
      path: '/appointments/:id',
      name: 'appointment',
      component: () => import('@/features/appointments/AppointmentDetailView.vue'),
      props: true,
      meta: { permission: 'appointments.view' },
    },
    {
      path: '/doctor',
      name: 'doctor-queue',
      component: () => import('@/features/doctor/DoctorQueueView.vue'),
      meta: { permission: 'consultations.view' },
    },
    {
      path: '/consultations/:id',
      name: 'consultation',
      component: () => import('@/features/doctor/ConsultationView.vue'),
      meta: { permission: 'consultations.view' },
    },
    {
      path: '/pharmacy',
      name: 'pharmacy-queue',
      component: () => import('@/features/pharmacy/PharmacyQueueView.vue'),
      meta: { permission: 'prescriptions.view' },
    },
    {
      path: '/pharmacy/drugs',
      name: 'drug-catalogue',
      component: () => import('@/features/pharmacy/DrugCatalogueView.vue'),
      meta: { permission: 'pharmacy.view' },
    },
    {
      path: '/pharmacy/prescriptions/:id',
      name: 'prescription',
      component: () => import('@/features/pharmacy/PrescriptionView.vue'),
      meta: { permission: 'prescriptions.view' },
    },
    {
      path: '/billing',
      name: 'bills',
      component: () => import('@/features/billing/BillListView.vue'),
      meta: { permission: 'billing.view' },
    },
    {
      path: '/billing/:id',
      name: 'bill',
      component: () => import('@/features/billing/BillDetailView.vue'),
      meta: { permission: 'billing.view' },
    },
    {
      path: '/checkout',
      name: 'checkout',
      component: () => import('@/features/checkout/CheckoutView.vue'),
      meta: { permission: 'visits.checkout' },
    },
    {
      path: '/triage',
      name: 'triage-queue',
      component: () => import('@/features/triage/TriageQueueView.vue'),
      meta: { permission: 'triage.view' },
    },
    {
      path: '/triage/:id',
      name: 'visit-triage',
      component: () => import('@/features/triage/VisitTriageView.vue'),
      props: true,
      meta: { permission: 'visits.view' },
    },
    {
      path: '/registration',
      name: 'registration-queue',
      component: () => import('@/features/registration/RegistrationQueueView.vue'),
      meta: { permission: 'patients.register' },
    },
    {
      path: '/patients/:id/register',
      name: 'patient-register',
      component: () => import('@/features/registration/RegisterPatientView.vue'),
      props: true,
      meta: { permission: 'patients.register' },
    },
    {
      path: '/patients',
      name: 'patients',
      component: () => import('@/features/patients/PatientListView.vue'),
      meta: { permission: 'patients.view' },
    },
    {
      path: '/patients/new',
      name: 'patient-new',
      component: () => import('@/features/patients/PatientFormView.vue'),
      meta: { permission: 'patients.create' },
    },
    {
      path: '/patients/:id',
      name: 'patient',
      component: () => import('@/features/patients/PatientDetailView.vue'),
      props: true,
      meta: { permission: 'patients.view' },
    },
    {
      path: '/patients/:id/edit',
      name: 'patient-edit',
      component: () => import('@/features/patients/PatientFormView.vue'),
      props: true,
      meta: { permission: 'patients.update' },
    },
    {
      path: '/admin/users',
      name: 'admin-users',
      component: () => import('@/features/admin-users/UserListView.vue'),
      meta: { permission: 'users.view' },
    },
    {
      path: '/admin/users/new',
      name: 'admin-user-new',
      component: () => import('@/features/admin-users/UserFormView.vue'),
      meta: { permission: 'users.create' },
    },
    {
      path: '/admin/users/:id',
      name: 'admin-user',
      component: () => import('@/features/admin-users/UserDetailView.vue'),
      props: true,
      meta: { permission: 'users.view' },
    },
    {
      path: '/admin/users/:id/edit',
      name: 'admin-user-edit',
      component: () => import('@/features/admin-users/UserFormView.vue'),
      props: true,
      meta: { permission: 'users.update' },
    },
    {
      path: '/admin/roles',
      name: 'admin-roles',
      component: () => import('@/features/admin-roles/RoleListView.vue'),
      meta: { permission: 'roles.view' },
    },
    {
      path: '/admin/roles/:name',
      name: 'admin-role',
      component: () => import('@/features/admin-roles/RoleDetailView.vue'),
      props: true,
      meta: { permission: 'roles.view' },
    },
    {
      path: '/lab',
      name: 'lab-worklist',
      component: () => import('@/features/lab/LabWorklistView.vue'),
      meta: { permission: 'lab_orders.view' },
    },
    {
      path: '/lab/orders/:id',
      name: 'lab-order',
      component: () => import('@/features/lab/LabOrderView.vue'),
      props: true,
      meta: { permission: 'lab_orders.view' },
    },
    {
      path: '/admin/tags',
      name: 'tag-inventory',
      component: () => import('@/features/tags/TagInventoryView.vue'),
      meta: { permission: 'tags.view' },
    },
    {
      path: '/admin/tags/print',
      name: 'tag-print',
      component: () => import('@/features/tags/TagPrintView.vue'),
      meta: { permission: 'tags.view' },
    },
    {
      path: '/admin/tags/:id',
      name: 'tag-detail',
      component: () => import('@/features/tags/TagDetailView.vue'),
      props: true,
      meta: { permission: 'tags.view' },
    },
    {
      path: '/admin/clinics',
      name: 'admin-clinics',
      component: () => import('@/features/admin-clinics/ClinicSetupView.vue'),
      meta: { permission: 'departments.view' },
    },
    {
      path: '/admin/clinics/doctors/:id',
      name: 'admin-practitioner',
      component: () => import('@/features/admin-clinics/PractitionerDetailView.vue'),
      meta: { permission: 'departments.view' },
    },
    {
      path: '/admin/settings',
      name: 'admin-settings',
      component: () => import('@/features/admin-settings/SettingsView.vue'),
      meta: { permission: 'settings.view' },
    },
    {
      path: '/admin/audit-logs',
      name: 'admin-audit-logs',
      component: () => import('@/features/admin-audit-logs/AuditLogListView.vue'),
      meta: { permission: 'audit_logs.view' },
    },
    // Development only: never registered in production builds.
    ...(import.meta.env.DEV
      ? [
          {
            path: '/dev/components',
            name: 'dev-components',
            component: () => import('@/features/dev/ComponentGallery.vue'),
          },
        ]
      : []),
    {
      path: '/access-denied',
      name: 'access-denied',
      component: () => import('@/features/home/AccessDeniedView.vue'),
    },
    {
      path: '/:pathMatch(.*)*',
      name: 'not-found',
      component: () => import('@/features/home/NotFoundView.vue'),
      meta: { public: true },
    },
  ],
})

export default router
