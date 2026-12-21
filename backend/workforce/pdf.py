from io import BytesIO
from pathlib import Path

from django.utils import timezone
from fpdf import FPDF

from .models import CompanyProfile

FONT_CANDIDATES = [
    Path("C:/Windows/Fonts/arial.ttf"),
    Path("C:/Windows/Fonts/calibri.ttf"),
    Path("/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"),
]
FONT_BOLD_CANDIDATES = [
    Path("C:/Windows/Fonts/arialbd.ttf"),
    Path("C:/Windows/Fonts/calibrib.ttf"),
    Path("/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"),
]

PAGE_BOTTOM = 274
SIGNATURE_HEIGHT = 32


def _font_path(candidates):
    for path in candidates:
        if path.exists():
            return str(path)
    return None


def _text(value, fallback="No informado"):
    if value is None:
        return fallback
    text = str(value).strip()
    return text or fallback


def _date(value):
    if not value:
        return "No informado"
    return value.strftime("%d/%m/%Y")


def _money(value):
    if value is None:
        return "No informado"
    return f"${value:,.0f}".replace(",", ".")


class ContractPDF(FPDF):
    def header(self):
        self.set_fill_color(8, 38, 61)
        self.rect(0, 0, 210, 15, "F")
        self.set_text_color(142, 224, 238)
        self.set_font("Contract", "B", 10)
        self.set_xy(12, 5)
        self.cell(0, 6, "INVERSIONES ENJAMARINE SpA  ·  Contrato individual de trabajo", ln=1)
        self.set_text_color(16, 33, 43)

    def footer(self):
        self.set_y(-11)
        self.set_font("Contract", "", 8)
        self.set_text_color(91, 113, 122)
        self.cell(0, 4, "Estipulaciones mínimas del artículo 10 del Código del Trabajo. Revisar con asesoría laboral antes de su uso oficial.", align="C")


def _clauses(contract, employee, company, place, date):
    return [
        (
            "PRIMERO: Lugar y fecha.",
            f"El presente contrato se celebra en {place}, con fecha {date}.",
        ),
        (
            "SEGUNDO: Individualización de las partes.",
            "Las partes se individualizan conforme al encabezado de este instrumento, incluyendo nacionalidad, "
            "domicilio y correo electrónico, y las fechas de nacimiento e ingreso del trabajador, según el artículo 10 N° 2 del Código del Trabajo.",
        ),
        (
            "TERCERO: Naturaleza de los servicios y lugar de trabajo.",
            f"El trabajador se obliga a prestar servicios como {_text(contract.position)}. "
            f"Funciones: {_text(contract.duties, 'Las propias del cargo y las que se le encomienden dentro de su especialidad.')} "
            f"Los servicios se prestarán en {_text(contract.workplace, 'los centros de cultivo, pontones e instalaciones donde opere la empresa')}. "
            "Si por la naturaleza de los servicios se precisare el desplazamiento del trabajador, se entenderá por lugar de trabajo "
            "la zona geográfica que comprenda la actividad de la empresa, conforme al artículo 10 del Código del Trabajo.",
        ),
        (
            "CUARTO: Remuneración.",
            f"El empleador pagará al trabajador una remuneración de {_money(contract.salary)}, "
            f"mediante {_text(contract.payment_method, 'transferencia bancaria o el medio que las partes acuerden')}, "
            f"con periodicidad {_text(contract.payment_period, 'mensual')}. "
            "Las cotizaciones previsionales y de salud se descontarán conforme a la legislación vigente.",
        ),
        (
            "QUINTO: Jornada de trabajo.",
            (
                f"La jornada ordinaria será de {contract.weekly_hours} horas semanales. "
                if contract.weekly_hours
                else "La jornada ordinaria será la máxima legal vigente. "
            )
            + f"Distribución: {_text(contract.schedule, 'según el sistema de turnos de la empresa')}. "
            + (
                f"Colación: {contract.meal_minutes} minutos, no imputables a la jornada. "
                if contract.meal_minutes
                else "Colación: el tiempo que las partes acuerden, no imputable a la jornada. "
            )
            + "Si la empresa opera con sistema de turnos, la jornada se sujetará al reglamento interno, conforme al artículo 10 N° 5 del Código del Trabajo.",
        ),
        (
            "SEXTO: Plazo del contrato.",
            (
                f"El contrato es de plazo fijo, desde el {_date(contract.start_date)} hasta el {_date(contract.end_date)}."
                if contract.kind == contract.Kind.FIXED
                else f"El contrato es de duración indefinida y comienza a regir el {_date(contract.start_date)}."
            )
            + f" Fecha de ingreso del trabajador: {_date(employee.hired_at or contract.start_date)}.",
        ),
        (
            "SÉPTIMO: Beneficios adicionales y demás pactos.",
            _text(
                contract.benefits,
                "No se pactan beneficios adicionales en especie, salvo los que la ley o un anexo posterior establezcan.",
            ),
        ),
        (
            "OCTAVO: Obligaciones generales.",
            "El trabajador se obliga a cumplir las normas de seguridad, bioseguridad e higiene aplicables a faenas acuícolas, "
            "el reglamento interno de la empresa y las instrucciones del empleador. El empleador se obliga a pagar la remuneración "
            "en la forma y período pactados y a respetar los derechos que el Código del Trabajo reconoce al trabajador.",
        ),
        (
            "NOVENO: Ejemplares.",
            "El presente contrato se firma en dos ejemplares del mismo tenor, quedando uno en poder de cada parte. "
            "La firma puede estamparse de manera manuscrita sobre este documento impreso o mediante firma electrónica conforme a la Ley 19.799.",
        ),
    ]


def _prepare_pdf():
    pdf = ContractPDF(format="A4")
    regular = _font_path(FONT_CANDIDATES)
    bold = _font_path(FONT_BOLD_CANDIDATES) or regular
    if not regular:
        raise RuntimeError("No se encontró una fuente compatible para generar el PDF.")
    pdf.add_font("Contract", "", regular)
    pdf.add_font("Contract", "B", bold)
    pdf.set_margins(12, 22, 12)
    pdf.set_auto_page_break(auto=False)
    pdf.add_page()
    pdf.set_y(22)
    return pdf


def _render_contract(contract, size, gap):
    company = CompanyProfile.current()
    employee = contract.employee
    pdf = _prepare_pdf()
    title = size + 3
    body = size
    line = size * 0.48

    pdf.set_font("Contract", "B", title)
    pdf.cell(0, line + 1.4, "CONTRATO INDIVIDUAL DE TRABAJO", ln=1)
    pdf.set_font("Contract", "", body)
    pdf.cell(0, line, f"Código: {_text(contract.code)}    Tipo: {contract.get_kind_display()}", ln=1)
    pdf.ln(gap)

    place = _text(contract.contract_place, company.city or "Puerto Montt")
    date = _date(contract.contract_date or timezone.localdate())
    pdf.set_x(pdf.l_margin)
    pdf.multi_cell(
        pdf.epw,
        line,
        f"En {place}, a {date}, entre {company.legal_name}, RUT {_text(company.rut)}, "
        f"representada por {_text(company.representative_name)}, {_text(company.representative_role)}, "
        f"RUT {_text(company.representative_rut)}, domiciliada en {_text(company.address, company.city)}, "
        f"correo {_text(company.email)}, en adelante \"el empleador\"; y don(ña) {employee.full_name}, "
        f"RUT {_text(employee.rut)}, de nacionalidad {_text(employee.nationality)}, nacido(a) el {_date(employee.birth_date)}, "
        f"domiciliado(a) en {_text(employee.address)}, correo {_text(employee.email)}, en adelante \"el trabajador\", "
        f"se ha convenido el siguiente contrato de trabajo:",
    )
    pdf.ln(gap)

    for heading, text in _clauses(contract, employee, company, place, date):
        pdf.set_x(pdf.l_margin)
        pdf.set_font("Contract", "B", body)
        pdf.multi_cell(pdf.epw, line, heading)
        pdf.set_x(pdf.l_margin)
        pdf.set_font("Contract", "", body)
        pdf.multi_cell(pdf.epw, line, text)
        pdf.ln(gap)

    pdf.content_end = pdf.get_y()
    pdf.set_font("Contract", "B", body)
    pdf.cell(0, line, "Firmas", ln=1)
    y = pdf.get_y() + 1
    _signature_block(pdf, 12, y, "Trabajador", employee.full_name, employee.rut, contract.worker_signature, contract.worker_signed_at, body)
    _signature_block(
        pdf,
        110,
        y,
        "Empleador",
        contract.company_signed_name or company.representative_name,
        company.representative_rut,
        contract.company_signature,
        contract.company_signed_at,
        body,
    )
    pdf.signature_bottom = pdf.get_y()
    return pdf


def build_contract_pdf(contract):
    pdf = None
    for size in (11, 10.5, 10, 9.5, 9, 8.5):
        probe = _render_contract(contract, size, 1.2)
        if probe.page_no() != 1 or probe.signature_bottom > PAGE_BOTTOM:
            continue
        leftover = PAGE_BOTTOM - probe.signature_bottom
        gap = 1.2 + max(0, leftover) / 11
        pdf = _render_contract(contract, size, gap)
        if pdf.page_no() == 1 and pdf.signature_bottom <= PAGE_BOTTOM + 1:
            break
    if pdf is None:
        pdf = _render_contract(contract, 8.5, 0.8)
    buffer = BytesIO()
    pdf.output(buffer)
    return buffer.getvalue()


def _signature_block(pdf, x, y, role, name, rut, image, signed_at, size):
    pdf.set_xy(x, y)
    pdf.set_font("Contract", "B", size)
    pdf.cell(84, 4.4, role, ln=0)
    if image:
        try:
            pdf.image(image.path, x=x, y=y + 5, w=46, h=14)
            image_bottom = y + 20
        except Exception:
            image_bottom = y + 13
    else:
        image_bottom = y + 13
    pdf.set_xy(x, image_bottom)
    pdf.set_font("Contract", "", size - 0.5)
    pdf.cell(84, 4.2, "______________________________", ln=2)
    pdf.set_x(x)
    pdf.cell(84, 4.2, _text(name), ln=2)
    pdf.set_x(x)
    pdf.cell(84, 4.2, f"RUT {_text(rut)}", ln=2)
    pdf.set_x(x)
    pdf.cell(84, 4.2, f"Fecha: {_date(signed_at.date()) if signed_at else '____________________'}", ln=2)
