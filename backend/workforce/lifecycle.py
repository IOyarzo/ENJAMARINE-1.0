from datetime import timedelta

from django.utils import timezone

from .models import Contract


EXPIRING_DAYS = 30


def refresh_contract_status(contract, save=True):
    if contract.status == Contract.Status.ENDED:
        return contract

    today = timezone.localdate()
    if contract.end_date and contract.end_date < today:
        next_status = Contract.Status.EXPIRED
    elif contract.status == Contract.Status.DRAFT and contract.sign_status != Contract.SignStatus.SIGNED:
        next_status = Contract.Status.DRAFT
    elif contract.sign_status != Contract.SignStatus.SIGNED:
        next_status = Contract.Status.PENDING_SIGNATURE if contract.status != Contract.Status.DRAFT else Contract.Status.DRAFT
    elif contract.start_date and contract.start_date > today:
        next_status = Contract.Status.SIGNED
    elif contract.end_date and today <= contract.end_date <= today + timedelta(days=EXPIRING_DAYS):
        next_status = Contract.Status.EXPIRING
    else:
        next_status = Contract.Status.ACTIVE

    if next_status != contract.status:
        contract.status = next_status
        if save:
            contract.save(update_fields=["status", "updated_at"])
    return contract


def refresh_contracts(queryset):
    for contract in queryset:
        refresh_contract_status(contract)
    return queryset
