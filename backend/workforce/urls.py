from django.urls import include, path
from rest_framework.routers import DefaultRouter

from .views import (
    CompanyProfileView,
    ContractAnnexViewSet,
    ContractSignatureViewSet,
    ContractViewSet,
    EmployeeDocumentViewSet,
    EmployeeViewSet,
    EmploymentHistoryViewSet,
    PayrollPeriodViewSet,
    PayslipViewSet,
    SignatureProviderView,
)

router = DefaultRouter()
router.register("employees", EmployeeViewSet, basename="employees")
router.register("employee-documents", EmployeeDocumentViewSet, basename="employee-documents")
router.register("employment-history", EmploymentHistoryViewSet, basename="employment-history")
router.register("contracts", ContractViewSet, basename="contracts")
router.register("contract-annexes", ContractAnnexViewSet, basename="contract-annexes")
router.register("contract-signatures", ContractSignatureViewSet, basename="contract-signatures")
router.register("payroll-periods", PayrollPeriodViewSet, basename="payroll-periods")
router.register("payslips", PayslipViewSet, basename="payslips")

urlpatterns = [
    path("company-profile/", CompanyProfileView.as_view()),
    path("signature-provider/", SignatureProviderView.as_view()),
    path("", include(router.urls)),
]
