import { supabaseRequest } from './supabase';

// Avisos por Telegram: conectar el Telegram de quien atiende el negocio con un código de un solo uso.

export interface TelegramChat {
  id: string;
  label: string;
  createdAt: string;
  professionalId?: string | null; // si el chat es de un maestro, solo recibe las citas de sus clases
  professionalName?: string | null;
}

export interface TelegramStatus {
  configured: boolean; // ¿ya está conectado el bot de la plataforma?
  bot: string | null; // usuario del bot, sin @
  codePending: boolean; // ¿hay un código sin usar y sin vencer? (así el panel sabe cuándo se conectó)
  chats: TelegramChat[];
}

export interface TelegramLinkCode {
  code: string;
  bot: string;
  expiresAt: string;
}

const rpc = <T>(name: string, body: Record<string, unknown>): Promise<T> =>
  supabaseRequest<T>(`/rest/v1/rpc/${name}`, { method: 'POST', asAdmin: true, body });

// Con mine = true son las funciones del Maestro: solo ve, conecta y quita sus propios Telegram.
export const getTelegramStatus = (businessId: string, mine = false): Promise<TelegramStatus> =>
  rpc<TelegramStatus>(mine ? 'get_my_telegram_status' : 'get_telegram_status', { p_business: businessId });

export const createTelegramLinkCode = (businessId: string, mine = false): Promise<TelegramLinkCode> =>
  rpc<TelegramLinkCode>(mine ? 'create_my_telegram_link_code' : 'create_telegram_link_code', { p_business: businessId });

export const removeTelegramChat = async (businessId: string, chatId: string, mine = false): Promise<void> => {
  await rpc(mine ? 'remove_my_telegram_chat' : 'remove_telegram_chat', { p_business: businessId, p_id: chatId });
};

// Regresa a cuántos chats se mandó (para Dueño y Gerencia, solo los que reciben todos los avisos)
export const sendTelegramTest = (businessId: string, mine = false): Promise<number> =>
  rpc<number>(mine ? 'send_my_telegram_test' : 'send_telegram_test', { p_business: businessId });

// Enlace que abre el bot con el código ya puesto (la persona solo toca "Iniciar")
export const buildTelegramLink = (bot: string, code: string): string => `https://t.me/${bot}?start=${code}`;
