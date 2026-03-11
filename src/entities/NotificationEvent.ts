import { NotificationEventType } from "@prisma/client";

export class NotificationEventEntity {
  static title(eventType: NotificationEventType): string {
    switch (eventType) {
      case NotificationEventType.NEW_INQUIRY:
        return "Nueva solicitud";
      case NotificationEventType.QUALIFIED_INQUIRY:
        return "Solicitud calificada";
      case NotificationEventType.QUOTE_GENERATED:
        return "Cotizacion generada";
      case NotificationEventType.READY_TO_CONTACT:
        return "Lista para contacto";
      default:
        return "Actualizacion";
    }
  }
}
