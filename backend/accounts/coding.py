from django.db import IntegrityError, transaction


def next_code(key, prefix, padding=6):
    from .models import RecordSequence

    with transaction.atomic():
        sequence = RecordSequence.objects.select_for_update().filter(key=key).first()
        if sequence is None:
            try:
                sequence = RecordSequence.objects.create(key=key, prefix=prefix, padding=padding, last_value=0)
            except IntegrityError:
                sequence = RecordSequence.objects.select_for_update().get(key=key)
        sequence = RecordSequence.objects.select_for_update().get(pk=sequence.pk)
        sequence.last_value += 1
        sequence.prefix = prefix
        sequence.padding = padding
        sequence.save(update_fields=["last_value", "prefix", "padding"])
        return f"{sequence.prefix}-{sequence.last_value:0{sequence.padding}d}"


def assign_code(instance):
    if getattr(instance, "code", None):
        return instance.code
    key = getattr(instance, "CODE_KEY", instance._meta.label_lower)
    prefix = getattr(instance, "CODE_PREFIX", "REG")
    code = next_code(key, prefix)
    type(instance)._base_manager.filter(pk=instance.pk).update(code=code)
    instance.code = code
    return code


def sync_sequence(key, prefix, last_value, padding=6):
    from .models import RecordSequence

    sequence, _ = RecordSequence.objects.get_or_create(
        key=key,
        defaults={"prefix": prefix, "padding": padding, "last_value": last_value},
    )
    if sequence.last_value < last_value:
        sequence.last_value = last_value
        sequence.prefix = prefix
        sequence.padding = padding
        sequence.save(update_fields=["last_value", "prefix", "padding"])
    return sequence
