// Redacta la conclusión de la lámina 19 de la presentación de fin de semana a partir de las actividades.
// Solo responde a una sesión iniciada en la app (token de Supabase) y usa la clave de Anthropic del servidor.

interface Req {
  method?: string;
  headers: Record<string, string | string[] | undefined>;
  body?: unknown;
}
interface Res {
  status(codigo: number): Res;
  json(cuerpo: unknown): void;
}
interface DiaEntrada {
  rotulo: string;
  actividades: string[];
  difusiones: number;
}

const INSTRUCCIONES = [
  'Redactas la conclusión de una presentación de mantención de telecomunicaciones (sitios LTE, generadores, baterías, CPE, fallas y difusiones).',
  'Escribe UNA sola frase en MAYÚSCULAS, en español, en tiempo pasado, de máximo 30 palabras.',
  'Resume lo realizado en el fin de semana según la lista que recibes. No inventes trabajos que no estén en la lista.',
  'No menciones la continuidad operacional: ya aparece en otra línea fija.',
  'Responde solo con la frase, sin comillas ni explicaciones.',
].join(' ');

export default async function handler(req: Req, res: Res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Método no permitido' });

  const token = String(req.headers.authorization ?? '').replace(/^Bearer\s+/i, '');
  const supabaseUrl = process.env.VITE_SUPABASE_URL ?? process.env.SUPABASE_URL;
  const supabaseAnon = process.env.VITE_SUPABASE_ANON_KEY ?? process.env.SUPABASE_ANON_KEY;
  const claveIA = process.env.ANTHROPIC_API_KEY;
  if (!supabaseUrl || !supabaseAnon || !claveIA) return res.status(500).json({ error: 'Falta configurar el servidor' });
  if (!token) return res.status(401).json({ error: 'Inicia sesión para usar esta función' });

  // La sesión se valida contra Supabase antes de gastar la clave de la IA.
  const sesion = await fetch(`${supabaseUrl}/auth/v1/user`, {
    headers: { apikey: supabaseAnon, authorization: `Bearer ${token}` },
  });
  if (!sesion.ok) return res.status(401).json({ error: 'Sesión no válida' });

  const dias = Array.isArray((req.body as { dias?: unknown } | undefined)?.dias)
    ? ((req.body as { dias: DiaEntrada[] }).dias)
    : [];
  const lista = dias
    .map(d => {
      const partes = [...d.actividades, ...(d.difusiones > 0 ? ['difusiones'] : [])];
      return `${d.rotulo}: ${partes.length ? partes.join('; ') : 'sin actividades registradas'}`;
    })
    .join('\n');
  if (!lista.trim()) return res.status(400).json({ error: 'No hay actividades para redactar' });

  const respuesta = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-api-key': claveIA,
      'anthropic-version': '2023-06-01',
    },
    body: JSON.stringify({
      model: 'claude-haiku-5-5',
      max_tokens: 150,
      system: INSTRUCCIONES,
      messages: [{ role: 'user', content: lista }],
    }),
  });
  if (!respuesta.ok) return res.status(502).json({ error: 'La IA no respondió' });

  const datos = (await respuesta.json()) as { content?: { type: string; text?: string }[] };
  const texto = datos.content?.find(c => c.type === 'text')?.text?.trim() ?? '';
  if (!texto) return res.status(502).json({ error: 'La IA devolvió una respuesta vacía' });
  return res.status(200).json({ texto });
}
