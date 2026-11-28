import { supabaseRequest } from './supabase';

// Avisos por Telegram: conectar el Telegram de quien atiende el negocio con un código de un solo uso.

export interface TelegramChat {
  id: string;
  label: string;
  createdAt: string;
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

export const getTelegramStatus = (businessId: string): Promise<TelegramStatus> =>
  rpc<TelegramStatus>('get_telegram_status', { p_business: businessId });

export const createTelegramLinkCode = (businessId: string): Promise<TelegramLinkCode> =>
  rpc<TelegramLinkCode>('create_telegram_link_code', { p_business: businessId });

export const removeTelegramChat = async (businessId: string, chatId: string): Promise<void> => {
  await rpc('remove_telegram_chat', { p_business: businessId, p_id: chatId });
};

// Regresa a cuántos chats se mandó
export const sendTelegramTest = (businessId: string): Promise<number> =>
  rpc<number>('send_telegram_test', { p_business: businessId });

// Enlace que abre el bot con el código ya puesto (la persona solo toca "Iniciar")
export const buildTelegramLink = (bot: string, code: string): string => `https://t.me/${bot}?start=${code}`;
