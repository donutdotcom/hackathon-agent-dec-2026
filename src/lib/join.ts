import QRCode from "qrcode";
import { loadPrompt } from "./prompts";

// Attendees join by texting the Keiki agent. On Keiki's shared iMessage number, the
// "(K-XXXXXX)" agent code in the message routes it to our agent; with a dedicated line
// (no KEIKI_AGENT_CODE) the number alone is enough.
export function joinMessage(eventName: string, eventCode: string) {
  const agentCode = process.env.KEIKI_AGENT_CODE;
  const routing = agentCode ? ` (K-${agentCode})` : "";
  return loadPrompt("join-message.txt", { event_name: eventName, event_code: eventCode }) + routing;
}

export function agentPhone() {
  return process.env.KEIKI_AGENT_PHONE || null;
}

// `sms:<number>?&body=` is the form both iOS and Android Messages accept.
export function smsUrl(phone: string, body: string) {
  return `sms:${phone}?&body=${encodeURIComponent(body)}`;
}

export function qrDataUrl(text: string) {
  return QRCode.toDataURL(text, { errorCorrectionLevel: "M", margin: 2, width: 320 });
}
