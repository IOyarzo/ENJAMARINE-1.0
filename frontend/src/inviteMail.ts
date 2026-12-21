export type InviteDraft = {
  to: string;
  username: string;
  activationUrl: string;
};

export function invitationText(draft: InviteDraft) {
  return [
    "Hola,",
    "",
    "Se creó una cuenta para ti en el portal interno de ENJAMARINE.",
    `Tu usuario institucional para ingresar es: ${draft.username}`,
    "Este usuario sirve solo para acceder al portal. No es una casilla de correo.",
    "",
    "Activa tu acceso y define tu contraseña personal en este enlace:",
    draft.activationUrl,
    "",
    "El enlace vence en 7 días.",
  ].join("\n");
}

export function invitationMailto(draft: InviteDraft) {
  const params = new URLSearchParams({
    subject: "Invitación al portal ENJAMARINE",
    body: invitationText(draft),
  });
  return `mailto:${draft.to}?${params.toString()}`;
}
