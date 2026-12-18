import { hashPhoneIdentity } from "../common/phone/phone-identity";
import type {
  ParsedUazapiWebhook,
  UazapiWebhookBody,
} from "../webhooks/uazapi-webhook-parser";

/**
 * [ALPHA PLUGIN — ISOLATED]
 * Enriquecimento não-invasivo do parser UAZAPI para:
 * - payloads aninhados em `body.data.*`
 * - `fromMe` (inclusive em `message.key.fromMe` / `body.key.fromMe`)
 * - legendas de PDF/documento, imagem, vídeo, documentWithCaptionMessage,
 *   ephemeralMessage, viewOnceMessage e `content.caption`
 * - proteção absoluta contra `contextInfo`/`quotedMessage` (nunca dispara regra em resposta citada)
 */

function recordValue(value: unknown): Record<string, unknown> | undefined {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined;
}

function firstString(value: unknown): string | undefined {
  if (typeof value !== "string") {
    return undefined;
  }
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

function extractFromMe(
  body: UazapiWebhookBody,
  message?: Record<string, unknown>,
): boolean | undefined {
  const messageKey = recordValue(message?.key);
  const bodyKey = recordValue(body.key);

  if (typeof message?.fromMe === "boolean") {
    return message.fromMe;
  }
  if (typeof messageKey?.fromMe === "boolean") {
    return messageKey.fromMe;
  }
  if (typeof body.fromMe === "boolean") {
    return body.fromMe;
  }
  if (typeof bodyKey?.fromMe === "boolean") {
    return bodyKey.fromMe;
  }

  return undefined;
}

function extractMediaCaptionOrNestedText(
  node: unknown,
  depth: number,
): string | undefined {
  if (depth > 4) {
    return undefined;
  }

  const directString = firstString(node);
  if (directString) {
    return directString;
  }

  const obj = recordValue(node);
  if (!obj) {
    return undefined;
  }

  const contentObj = recordValue(obj.content);
  const mediaObj = recordValue(obj.media);
  const extendedTextMessage = recordValue(obj.extendedTextMessage);
  const documentMessage = recordValue(obj.documentMessage);
  const imageMessage = recordValue(obj.imageMessage);
  const videoMessage = recordValue(obj.videoMessage);

  const directCandidate =
    firstString(obj.text) ??
    firstString(obj.body) ??
    firstString(obj.caption) ??
    firstString(obj.conversation) ??
    firstString(obj.messageText) ??
    (typeof obj.content === "string" ? firstString(obj.content) : undefined) ??
    firstString(contentObj?.text) ??
    firstString(contentObj?.caption) ??
    firstString(contentObj?.description) ??
    firstString(mediaObj?.caption) ??
    firstString(mediaObj?.text) ??
    firstString(extendedTextMessage?.text) ??
    firstString(documentMessage?.caption) ??
    firstString(imageMessage?.caption) ??
    firstString(videoMessage?.caption);

  if (directCandidate) {
    return directCandidate;
  }

  // Unwrap Baileys / GoWS / Uazapi nested wrappers (never contextInfo or quotedMessage).
  const wrappers = [
    obj.message,
    recordValue(obj.documentWithCaptionMessage)?.message,
    obj.documentWithCaptionMessage,
    recordValue(obj.viewOnceMessage)?.message,
    recordValue(obj.viewOnceMessageV2)?.message,
    recordValue(obj.viewOnceMessageV2Extension)?.message,
    recordValue(obj.ephemeralMessage)?.message,
  ];

  for (const wrapper of wrappers) {
    if (!wrapper) {
      continue;
    }

    const nested = extractMediaCaptionOrNestedText(wrapper, depth + 1);
    if (nested) {
      return nested;
    }
  }

  return undefined;
}

function extractFallbackMessageText(body: UazapiWebhookBody): string | undefined {
  const data = recordValue(body.data);
  const rawMessage = body.message ?? data?.message;

  if (typeof rawMessage === "string") {
    const direct = firstString(rawMessage);
    if (direct) {
      return direct;
    }
  }

  const messageObject = recordValue(rawMessage);
  if (messageObject) {
    const plainText =
      firstString(messageObject.text) ??
      firstString(messageObject.body) ??
      firstString(messageObject.message) ??
      firstString(messageObject.conversation);

    if (plainText) {
      return plainText;
    }

    const mediaCaption = extractMediaCaptionOrNestedText(messageObject, 0);
    if (mediaCaption) {
      return mediaCaption;
    }
  }

  const bodyContent = recordValue(body.content);
  const dataContent = recordValue(data?.content);

  return (
    firstString(body.caption) ??
    (typeof body.content === "string"
      ? firstString(body.content)
      : (firstString(bodyContent?.text) ??
        firstString(bodyContent?.caption) ??
        firstString(bodyContent?.description))) ??
    firstString(data?.text) ??
    firstString(data?.body) ??
    firstString(data?.messageText) ??
    firstString(data?.caption) ??
    (typeof data?.content === "string"
      ? firstString(data.content)
      : (firstString(dataContent?.text) ??
        firstString(dataContent?.caption) ??
        firstString(dataContent?.description)))
  );
}

export function enrichAlphaUazapiWebhook(
  body: UazapiWebhookBody,
  parsed: ParsedUazapiWebhook,
): ParsedUazapiWebhook {
  const data = recordValue(body.data);
  const message = recordValue(body.message) ?? recordValue(data?.message);
  const messageKey = recordValue(message?.key);
  const chat = recordValue(body.chat) ?? recordValue(data?.chat);
  const contact = recordValue(body.contact) ?? recordValue(data?.contact);

  const phone =
    parsed.phone ??
    firstString(contact?.phone) ??
    firstString(chat?.phone) ??
    firstString(message?.chatid) ??
    firstString(chat?.wa_chatid) ??
    firstString(message?.sender_pn) ??
    firstString(messageKey?.remoteJid);

  const externalEventId =
    parsed.externalEventId ??
    firstString(message?.id) ??
    firstString(message?.messageid) ??
    firstString(messageKey?.id);

  const waChatId = parsed.waChatId ?? firstString(chat?.wa_chatid);

  const contactName =
    parsed.contactName ??
    firstString(contact?.name) ??
    firstString(chat?.wa_name) ??
    firstString(chat?.name);

  const isGroupChat =
    parsed.isGroupChat !== undefined
      ? parsed.isGroupChat
      : typeof chat?.wa_isGroup === "boolean"
        ? chat.wa_isGroup
        : undefined;

  const messageText = parsed.messageText ?? extractFallbackMessageText(body);
  const fromMe = extractFromMe(body, message);

  return {
    ...parsed,
    externalEventId,
    phone,
    waChatId,
    phoneHash: parsed.phoneHash ?? hashPhoneIdentity(phone),
    contactName,
    messageText,
    fromMe,
    isGroupChat,
  };
}
