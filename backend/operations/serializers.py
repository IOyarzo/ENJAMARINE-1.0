from rest_framework import serializers

from workforce.serializers import TraceSerializerMixin

from .models import (
    Farm,
    Logbook,
    LogbookAttachment,
    LogbookHistory,
    LogbookMember,
    Pontoon,
    PontoonDocument,
    ServiceAttachment,
    ServiceLog,
    ServiceOther,
    ServiceStaff,
    ServiceTransport,
    WorkAttachment,
    WorkOrder,
    WorkProgress,
)


class FarmSerializer(TraceSerializerMixin):
    class Meta:
        model = Farm
        fields = "__all__"
        read_only_fields = ("code", "created_by", "updated_by", "created_at", "updated_at", "is_deleted", "deleted_at", "deleted_by")


class PontoonSerializer(TraceSerializerMixin):
    farm_name = serializers.CharField(source="farm.name", read_only=True)
    farm_code = serializers.CharField(source="farm.code", read_only=True)
    supervisor_name = serializers.CharField(source="supervisor.full_name", read_only=True)

    class Meta:
        model = Pontoon
        fields = "__all__"
        read_only_fields = ("code", "created_by", "updated_by", "created_at", "updated_at", "is_deleted", "deleted_at", "deleted_by")


class PontoonDocumentSerializer(serializers.ModelSerializer):
    class Meta:
        model = PontoonDocument
        fields = "__all__"


class WorkProgressSerializer(serializers.ModelSerializer):
    class Meta:
        model = WorkProgress
        fields = "__all__"
        read_only_fields = ("created_by", "created_at")


class WorkAttachmentSerializer(serializers.ModelSerializer):
    class Meta:
        model = WorkAttachment
        fields = "__all__"


class WorkOrderSerializer(TraceSerializerMixin):
    pontoon_name = serializers.CharField(source="pontoon.name", read_only=True)
    pontoon_code = serializers.CharField(source="pontoon.code", read_only=True)
    supervisor_name = serializers.CharField(source="supervisor.full_name", read_only=True)
    worker_names = serializers.SerializerMethodField()
    progress = WorkProgressSerializer(many=True, read_only=True)

    def get_worker_names(self, obj):
        return ", ".join(worker.full_name for worker in obj.workers.all())

    class Meta:
        model = WorkOrder
        fields = "__all__"
        read_only_fields = ("code", "created_by", "updated_by", "created_at", "updated_at", "is_deleted", "deleted_at", "deleted_by")


class LogbookAttachmentSerializer(serializers.ModelSerializer):
    class Meta:
        model = LogbookAttachment
        fields = "__all__"
        read_only_fields = ("code", "uploaded_at", "is_deleted", "deleted_at", "deleted_by")


class ServiceAttachmentSerializer(serializers.ModelSerializer):
    class Meta:
        model = ServiceAttachment
        fields = "__all__"
        read_only_fields = ("code", "uploaded_at", "is_deleted", "deleted_at", "deleted_by")


class LogbookHistorySerializer(serializers.ModelSerializer):
    class Meta:
        model = LogbookHistory
        fields = "__all__"


class ServiceStaffSerializer(TraceSerializerMixin):
    service_code = serializers.CharField(source="service.code", read_only=True)
    employee_name = serializers.CharField(source="employee.full_name", read_only=True)
    employee_rut = serializers.CharField(source="employee.rut", read_only=True)
    employee_position = serializers.CharField(source="employee.position", read_only=True)

    class Meta:
        model = ServiceStaff
        fields = "__all__"
        read_only_fields = ("code", "created_by", "updated_by", "created_at", "updated_at", "is_deleted", "deleted_at", "deleted_by")
        extra_kwargs = {"personal_name": {"required": False, "allow_blank": True}}

    def validate(self, attrs):
        employee = attrs.get("employee") or getattr(self.instance, "employee", None)
        if not employee:
            raise serializers.ValidationError({"employee": "Selecciona un trabajador registrado."})
        attrs["personal_name"] = employee.full_name
        return attrs


class ServiceTransportSerializer(TraceSerializerMixin):
    service_code = serializers.CharField(source="service.code", read_only=True)
    employee_name = serializers.CharField(source="employee.full_name", read_only=True)

    class Meta:
        model = ServiceTransport
        fields = "__all__"
        read_only_fields = ("code", "created_by", "updated_by", "created_at", "updated_at", "is_deleted", "deleted_at", "deleted_by")


class ServiceOtherSerializer(TraceSerializerMixin):
    service_code = serializers.CharField(source="service.code", read_only=True)
    product_name = serializers.CharField(source="product.name", read_only=True)

    class Meta:
        model = ServiceOther
        fields = "__all__"
        read_only_fields = ("code", "created_by", "updated_by", "created_at", "updated_at", "is_deleted", "deleted_at", "deleted_by")


class ServiceLogSerializer(TraceSerializerMixin):
    farm_name = serializers.CharField(source="farm.name", read_only=True)
    pontoon_name = serializers.CharField(source="pontoon.name", read_only=True)
    work_order_code = serializers.CharField(source="work_order.code", read_only=True)
    staff = ServiceStaffSerializer(many=True, read_only=True)
    transports = ServiceTransportSerializer(many=True, read_only=True)
    others = ServiceOtherSerializer(many=True, read_only=True)
    attachments = ServiceAttachmentSerializer(many=True, read_only=True)

    class Meta:
        model = ServiceLog
        fields = "__all__"
        read_only_fields = ("code", "created_by", "updated_by", "created_at", "updated_at", "is_deleted", "deleted_at", "deleted_by")


class LogbookMemberSerializer(TraceSerializerMixin):
    employee_name = serializers.CharField(source="employee.full_name", read_only=True)
    employee_rut = serializers.CharField(source="employee.rut", read_only=True)
    employee_position = serializers.CharField(source="employee.position", read_only=True)
    employee_code = serializers.CharField(source="employee.code", read_only=True)
    status_label = serializers.CharField(source="get_status_display", read_only=True)

    class Meta:
        model = LogbookMember
        fields = "__all__"
        read_only_fields = ("code", "created_by", "updated_by", "created_at", "updated_at", "is_deleted", "deleted_at", "deleted_by")


class LogbookSerializer(TraceSerializerMixin):
    pontoon_name = serializers.CharField(source="pontoon.name", read_only=True)
    pontoon_code = serializers.CharField(source="pontoon.code", read_only=True)
    farm_name = serializers.CharField(source="pontoon.farm.name", read_only=True)
    author_name = serializers.CharField(source="author.full_name", read_only=True)
    supervisor_name = serializers.SerializerMethodField()
    worker_name = serializers.SerializerMethodField()
    worker_rut = serializers.SerializerMethodField()
    worker_position = serializers.SerializerMethodField()
    worker_code = serializers.SerializerMethodField()
    status_label = serializers.CharField(source="get_status_display", read_only=True)
    participant_names = serializers.SerializerMethodField()
    workers = serializers.ListField(child=serializers.IntegerField(), write_only=True, required=False)
    member_updates = serializers.ListField(child=serializers.DictField(), write_only=True, required=False)
    members = LogbookMemberSerializer(many=True, read_only=True)
    history = LogbookHistorySerializer(many=True, read_only=True)
    attachments = LogbookAttachmentSerializer(many=True, read_only=True)

    def _members(self, obj):
        return list(obj.members.all())

    def _worker(self, obj):
        members = self._members(obj)
        if members:
            return members[0].employee
        return obj.worker or obj.author

    def get_supervisor_name(self, obj):
        if obj.supervisor_id:
            return obj.supervisor.full_name
        if obj.pontoon_id and obj.pontoon.supervisor_id:
            return obj.pontoon.supervisor.full_name
        return ""

    def get_worker_name(self, obj):
        names = [member.employee.full_name for member in self._members(obj)]
        if names:
            return ", ".join(names)
        worker = self._worker(obj)
        return worker.full_name if worker else ""

    def get_worker_rut(self, obj):
        ruts = [member.employee.rut for member in self._members(obj) if member.employee.rut]
        if ruts:
            return ", ".join(ruts)
        worker = self._worker(obj)
        return worker.rut if worker else ""

    def get_worker_position(self, obj):
        worker = self._worker(obj)
        return worker.position if worker else ""

    def get_worker_code(self, obj):
        worker = self._worker(obj)
        return worker.code if worker else ""

    def get_participant_names(self, obj):
        names = [member.employee.full_name for member in self._members(obj)]
        if names:
            return ", ".join(names)
        return ", ".join(person.full_name for person in obj.participants.all())

    def validate(self, attrs):
        workers = attrs.get("workers")
        if workers is None and self.instance is None:
            worker = attrs.get("worker") or attrs.get("author")
            workers = [worker.id] if worker else []
        if self.instance is None and not workers:
            raise serializers.ValidationError({"workers": "Selecciona al menos un trabajador registrado."})
        if workers is not None and len(workers) == 0:
            raise serializers.ValidationError({"workers": "Selecciona al menos un trabajador registrado."})
        if workers:
            from workforce.models import Employee
            first = Employee.objects.filter(pk=workers[0]).first()
            if not first:
                raise serializers.ValidationError({"workers": "Hay trabajadores que no están registrados."})
            attrs["worker"] = attrs.get("worker") or first
        elif not attrs.get("worker") and not getattr(self.instance, "worker", None):
            worker = attrs.get("author") or getattr(self.instance, "author", None)
            if worker:
                attrs["worker"] = worker
        if not attrs.get("title") and not getattr(self.instance, "title", ""):
            work_done = attrs.get("work_done") or getattr(self.instance, "work_done", "")
            if work_done:
                attrs["title"] = str(work_done)[:180]
        return attrs

    def _sync_members(self, book, worker_ids):
        from workforce.models import Employee

        worker_ids = [int(value) for value in dict.fromkeys(worker_ids or []) if value]
        if not worker_ids:
            return
        employees = {item.id: item for item in Employee.objects.filter(pk__in=worker_ids)}
        missing = [value for value in worker_ids if value not in employees]
        if missing:
            raise serializers.ValidationError({"workers": "Hay trabajadores que no están registrados."})
        existing = {member.employee_id: member for member in LogbookMember.all_objects.filter(logbook=book)}
        request = self.context.get("request")
        user = getattr(request, "user", None)
        for employee_id in worker_ids:
            member = existing.get(employee_id)
            if member:
                if member.is_deleted:
                    member.is_deleted = False
                    member.deleted_at = None
                    member.deleted_by = None
                    member.updated_by = user
                    member.save()
            else:
                LogbookMember.objects.create(
                    logbook=book,
                    employee_id=employee_id,
                    status=book.status or Logbook.Status.PENDING,
                    check_in=book.assigned_at,
                    created_by=user,
                    updated_by=user,
                )
        for employee_id, member in existing.items():
            if employee_id not in worker_ids and not member.is_deleted:
                member.soft_delete(user)
        book.participants.set(worker_ids)
        if book.worker_id not in worker_ids:
            book.worker_id = worker_ids[0]
            book.save(update_fields=["worker"])

    def _apply_member_updates(self, book, updates):
        request = self.context.get("request")
        user = getattr(request, "user", None)
        for item in updates or []:
            employee_id = item.get("employee")
            member = book.members.filter(employee_id=employee_id).first()
            if not member:
                continue
            for field in ("status", "observations", "check_in", "check_out", "completed_at", "lodging"):
                if field in item:
                    setattr(member, field, item.get(field) or ("" if field in {"observations", "lodging", "status"} else None))
            member.updated_by = user
            member.save()

    def create(self, validated_data):
        workers = validated_data.pop("workers", None)
        validated_data.pop("member_updates", None)
        book = super().create(validated_data)
        if not workers and book.worker_id:
            workers = [book.worker_id]
        self._sync_members(book, workers)
        return book

    def update(self, instance, validated_data):
        workers = validated_data.pop("workers", None)
        member_updates = validated_data.pop("member_updates", None)
        book = super().update(instance, validated_data)
        if workers is not None:
            self._sync_members(book, workers)
        if member_updates is not None:
            self._apply_member_updates(book, member_updates)
        return book

    class Meta:
        model = Logbook
        fields = "__all__"
        read_only_fields = ("code", "created_by", "updated_by", "created_at", "updated_at", "is_deleted", "deleted_at", "deleted_by")
        extra_kwargs = {
            "work_done": {"required": False, "allow_blank": True},
            "recorded_at": {"required": False, "allow_null": True},
            "title": {"required": False, "allow_blank": True},
            "worker": {"required": False, "allow_null": True},
        }
