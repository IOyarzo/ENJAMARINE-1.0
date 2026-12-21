from rest_framework import serializers

from .lifecycle import refresh_contract_status
from .models import CompanyProfile, Contract, ContractAnnex, ContractSignature, Employee, EmployeeDocument, EmploymentHistory, Payslip, PayrollPeriod


class TraceSerializerMixin(serializers.ModelSerializer):
    created_by_name = serializers.SerializerMethodField()
    updated_by_name = serializers.SerializerMethodField()

    def get_created_by_name(self, obj):
        user = getattr(obj, "created_by", None) or getattr(obj, "uploaded_by", None)
        return getattr(user, "email", "") if user else ""

    def get_updated_by_name(self, obj):
        user = getattr(obj, "updated_by", None)
        return getattr(user, "email", "") if user else ""


class EmployeeSerializer(TraceSerializerMixin):
    full_name = serializers.CharField(read_only=True)
    farm_name = serializers.CharField(source="farm.name", read_only=True)
    pontoon_name = serializers.CharField(source="pontoon.name", read_only=True)
    account_id = serializers.SerializerMethodField()
    account_code = serializers.SerializerMethodField()
    account_email = serializers.SerializerMethodField()

    class Meta:
        model = Employee
        fields = "__all__"
        read_only_fields = ("code", "created_by", "updated_by", "created_at", "updated_at", "is_deleted", "deleted_at", "deleted_by")

    def get_account_id(self, obj):
        account = getattr(obj, "account", None)
        return account.id if account else None

    def get_account_code(self, obj):
        account = getattr(obj, "account", None)
        return account.code if account else ""

    def get_account_email(self, obj):
        account = getattr(obj, "account", None)
        return account.email if account else ""


class EmployeeDocumentSerializer(serializers.ModelSerializer):
    employee_name = serializers.CharField(source="employee.full_name", read_only=True)
    employee_code = serializers.CharField(source="employee.code", read_only=True)

    class Meta:
        model = EmployeeDocument
        fields = "__all__"
        read_only_fields = ("code", "uploaded_by", "uploaded_at", "is_deleted", "deleted_at", "deleted_by")


class EmploymentHistorySerializer(serializers.ModelSerializer):
    employee_name = serializers.CharField(source="employee.full_name", read_only=True)
    employee_code = serializers.CharField(source="employee.code", read_only=True)

    class Meta:
        model = EmploymentHistory
        fields = "__all__"
        read_only_fields = ("code", "created_by", "is_deleted", "deleted_at", "deleted_by")


class ContractAnnexSerializer(TraceSerializerMixin):
    contract_code = serializers.CharField(source="contract.code", read_only=True)

    class Meta:
        model = ContractAnnex
        fields = "__all__"
        read_only_fields = ("code", "created_by", "updated_by", "created_at", "updated_at", "is_deleted", "deleted_at", "deleted_by")


class ContractSignatureSerializer(TraceSerializerMixin):
    contract_code = serializers.CharField(source="contract.code", read_only=True)
    employee_name = serializers.CharField(source="contract.employee.full_name", read_only=True)
    party_label = serializers.CharField(source="get_party_display", read_only=True)
    status_label = serializers.CharField(source="get_status_display", read_only=True)
    method_label = serializers.CharField(source="get_method_display", read_only=True)

    class Meta:
        model = ContractSignature
        fields = "__all__"
        read_only_fields = ("code", "created_by", "updated_by", "created_at", "updated_at", "is_deleted", "deleted_at", "deleted_by")


class ContractSerializer(TraceSerializerMixin):
    employee_name = serializers.CharField(source="employee.full_name", read_only=True)
    employee_rut = serializers.CharField(source="employee.rut", read_only=True)
    previous_contract_code = serializers.CharField(source="previous_contract.code", read_only=True)
    status_label = serializers.CharField(source="get_status_display", read_only=True)
    annexes = ContractAnnexSerializer(many=True, read_only=True)
    signatures = ContractSignatureSerializer(many=True, read_only=True)

    def to_representation(self, instance):
        refresh_contract_status(instance)
        return super().to_representation(instance)

    class Meta:
        model = Contract
        fields = "__all__"
        read_only_fields = (
            "code",
            "worker_signature",
            "company_signature",
            "worker_signed_name",
            "company_signed_name",
            "worker_signed_at",
            "company_signed_at",
            "sign_status",
            "created_by",
            "updated_by",
            "created_at",
            "updated_at",
            "is_deleted",
            "deleted_at",
            "deleted_by",
        )


class PayrollPeriodSerializer(TraceSerializerMixin):
    class Meta:
        model = PayrollPeriod
        fields = "__all__"
        read_only_fields = ("code", "created_by", "updated_by", "created_at", "updated_at", "is_deleted", "deleted_at", "deleted_by")


class CompanyProfileSerializer(serializers.ModelSerializer):
    class Meta:
        model = CompanyProfile
        fields = (
            "id",
            "legal_name",
            "rut",
            "address",
            "city",
            "email",
            "representative_name",
            "representative_rut",
            "representative_role",
        )


class PayslipSerializer(TraceSerializerMixin):
    employee_name = serializers.CharField(source="employee.full_name", read_only=True)
    employee_code = serializers.CharField(source="employee.code", read_only=True)
    period_name = serializers.CharField(source="period.name", read_only=True)
    period_code = serializers.CharField(source="period.code", read_only=True)

    class Meta:
        model = Payslip
        fields = "__all__"
        read_only_fields = ("code", "net_pay", "created_by", "updated_by", "created_at", "updated_at", "is_deleted", "deleted_at", "deleted_by")
