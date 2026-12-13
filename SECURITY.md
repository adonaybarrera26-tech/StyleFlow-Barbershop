# Seguridad

Si encuentras un problema de seguridad en esta app, **no lo publiques**: escríbenos a
ventas@balamlogic.com con el asunto "Seguridad" y los pasos para repetirlo. Respondemos lo antes posible.

Qué protege esta app:

- Solo el dueño de cada negocio, con su correo y contraseña, puede ver las citas y los datos de sus clientes.
- Cualquier persona puede apartar, ver y cancelar sus citas con su celular, pero no puede leer las de otros.
- Las claves privadas (por ejemplo, la del bot de Telegram) viven en la bóveda de la base de datos, nunca en este repositorio.
- La llave `anonKey` de `constants.ts` es pública a propósito (es la que usa cualquier navegador); no da acceso a nada que las reglas de la base de datos no permitan.
- Las reservas pueden llevar un CAPTCHA (Cloudflare Turnstile) que se confirma en el servidor, además del freno de 40 citas nuevas por negocio cada 10 minutos.
- Cada cambio pasa por un PR donde se buscan llaves o tokens filtrados (gitleaks), dependencias con vulnerabilidades altas (audit-ci) y código inseguro (Semgrep), además de una revisión independiente.
