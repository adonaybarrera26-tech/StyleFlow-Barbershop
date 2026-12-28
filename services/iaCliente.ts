// App "Claude" registrada en Supabase › Authentication › OAuth Apps (spec #39). No es secreto: la dueña lo pega en su Claude.
// Lo usan la pantalla /conectar-ia y el conector (supabase/functions/mcp-negocio), que solo aceptan esta app.
// Vacío = las dos dicen que todavía no está disponible. Si cambia, hay que volver a publicar el conector.
export const IA_CLIENT_ID = '94b4f642-f385-4bed-a8a0-70b431226840';
