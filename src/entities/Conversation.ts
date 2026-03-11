import { Prisma } from "@prisma/client";

export class ConversationEntity {
  static remember(
    context: Prisma.JsonValue | null | undefined,
    key: string,
    value: unknown,
  ): Prisma.JsonObject {
    const base = (context ?? {}) as Prisma.JsonObject;
    return {
      ...base,
      [key]: (value === undefined ? null : (value as Prisma.JsonValue)),
    };
  }

  static getRemembered<T>(
    context: Prisma.JsonValue | null | undefined,
    key: string,
  ): T | undefined {
    const base = (context ?? {}) as Prisma.JsonObject;
    return base[key] as T | undefined;
  }
}
