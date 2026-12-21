from django.contrib import admin

from .models import CompanyProfile, Contract, ContractAnnex, Employee, EmployeeDocument, EmploymentHistory, Payslip, PayrollPeriod

admin.site.register(CompanyProfile)
admin.site.register(Employee)
admin.site.register(EmployeeDocument)
admin.site.register(EmploymentHistory)
admin.site.register(Contract)
admin.site.register(ContractAnnex)
admin.site.register(PayrollPeriod)
admin.site.register(Payslip)
