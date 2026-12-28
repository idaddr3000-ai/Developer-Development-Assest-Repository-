import fs from 'node:fs';
import path from 'node:path';
import dotenv from 'dotenv';
import express, { type Request, type Response } from 'express';
import { GoogleGenAI } from '@google/genai';

dotenv.config();

const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';

// Load public Firebase web config for verifying Firebase Auth ID tokens server-side
let firebaseApiKey = '';
try {
  const cfgPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
  const raw = fs.readFileSync(cfgPath, 'utf-8');
  const parsed = JSON.parse(raw) as { apiKey?: string };
  firebaseApiKey = typeof parsed.apiKey === 'string' ? parsed.apiKey : '';
} catch {
  firebaseApiKey = '';
}

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
});

interface AssistantHistoryItem {
  role: 'user' | 'assistant';
  text: string;
}

interface AssistantRequestBody {
  prompt?: unknown;
  projectName?: unknown;
  unityVersion?: unknown;
  activeFileName?: unknown;
  activeCode?: unknown;
  projectFiles?: unknown;
  speedMode?: unknown;
  history?: unknown;
}

interface AssistantStructuredReply {
  reply: string;
  fileName: string;
  folder: string;
  code: string;
}

async function verifyFirebaseIdToken(req: Request): Promise<string | null> {
  const authHeader = req.headers.authorization || '';
  if (!authHeader.startsWith('Bearer ')) return null;
  const idToken = authHeader.slice(7).trim();
  if (!idToken || idToken.length > 4096 || !firebaseApiKey) return null;

  try {
    const resp = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(firebaseApiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken }),
      }
    );
    if (!resp.ok) return null;
    const data = (await resp.json()) as { users?: Array<{ localId?: string }> };
    const uid = data.users?.[0]?.localId;
    return typeof uid === 'string' && uid.length > 0 ? uid : null;
  } catch {
    return null;
  }
}

function sanitizeText(val: unknown, maxLen: number): string {
  if (typeof val !== 'string') return '';
  return val.slice(0, maxLen).trim();
}

function sanitizeProjectFiles(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .slice(0, 40)
    .filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
    .map((item) => item.trim().slice(0, 140));
}

function sanitizeHistory(raw: unknown): AssistantHistoryItem[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .slice(-8)
    .filter(
      (item): item is { role: 'user' | 'assistant'; text: string } =>
        Boolean(item) &&
        typeof item === 'object' &&
        ((item as { role?: unknown }).role === 'user' ||
          (item as { role?: unknown }).role === 'assistant') &&
        typeof (item as { text?: unknown }).text === 'string'
    )
    .map((item) => ({
      role: item.role,
      text: item.text.slice(0, 2200),
    }));
}

function buildAssistantInput(body: AssistantRequestBody): {
  prompt: string;
  input: string;
  thinkingLevel: 'minimal' | 'low' | 'medium';
} {
  const prompt = sanitizeText(body.prompt, 4000);
  const projectName = sanitizeText(body.projectName, 80) || 'Unity Project';
  const unityVersion = sanitizeText(body.unityVersion, 32) || 'Unity 6 (6000.0)';
  const activeFileName = sanitizeText(body.activeFileName, 100);
  const activeCode = sanitizeText(body.activeCode, 24000);
  const projectFiles = sanitizeProjectFiles(body.projectFiles);
  const history = sanitizeHistory(body.history);
  const speedMode = body.speedMode === 'smart' ? 'smart' : 'fast';

  const contextParts: string[] = [
    `Project: ${projectName}`,
    `Unity Version: ${unityVersion}`,
  ];
  if (projectFiles.length > 0) {
    contextParts.push(`Project Files:\n${projectFiles.map((f) => `- ${f}`).join('\n')}`);
  }
  if (activeFileName) {
    contextParts.push(`Active Script: ${activeFileName}`);
  }
  if (activeCode) {
    contextParts.push(`Current Script Code:\n\`\`\`csharp\n${activeCode}\n\`\`\``);
  }
  if (history.length > 0) {
    const formatted = history
      .map((m) => `${m.role === 'user' ? 'Developer' : 'Assistant'}: ${m.text}`)
      .join('\n');
    contextParts.push(`Recent Conversation:\n${formatted}`);
  }
  contextParts.push(`Developer Request:\n${prompt}`);

  return {
    prompt,
    input: contextParts.join('\n\n'),
    thinkingLevel: speedMode === 'smart' ? 'medium' : 'minimal',
  };
}

function mapGeminiErrorStatus(msg: string): number {
  if (msg.includes('429') || msg.includes('RESOURCE_EXHAUSTED')) return 429;
  if (msg.includes('403') || msg.includes('API_KEY_INVALID')) return 403;
  return 500;
}

const STREAM_SYSTEM_INSTRUCTION =
  'You are a fast, practical Unity C# and indie game development assistant inside DDCSAS. ' +
  'Help teammates write clean, ready-to-compile MonoBehaviour scripts, debug Unity Console errors, and explain Inspector setup clearly and concisely for their exact Unity version. ' +
  'When generating or updating a script, always output the complete script inside a fenced code block (```csharp) and put this exact comment on line 1 inside the block: // File: Assets/Scripts/FolderName/ClassName.cs (using the matching C# class name). ' +
  'Use clear short bullet points outside code blocks for Unity Inspector steps. Avoid filler and stay direct so developers can copy, save, and play fast.';

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '200kb' }));

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ ok: true, version: '1.2.0' });
  });

  app.post('/api/assistant/stream', async (req: Request, res: Response) => {
    const uid = await verifyFirebaseIdToken(req);
    if (!uid) {
      res.status(401).json({ error: 'Please sign in to use the Unity assistant.' });
      return;
    }

    if (!process.env.GEMINI_API_KEY) {
      res.status(503).json({
        error: 'Assistant API key is not configured. Check Settings > Secrets in AI Studio.',
      });
      return;
    }

    const { prompt, input, thinkingLevel } = buildAssistantInput((req.body || {}) as AssistantRequestBody);
    if (!prompt) {
      res.status(400).json({ error: 'Please enter a question or code request.' });
      return;
    }

    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    let clientClosed = false;
    req.on('close', () => {
      clientClosed = true;
    });

    const writeEvent = (event: string, payload: unknown) => {
      if (clientClosed || res.writableEnded) return;
      res.write(`event: ${event}\ndata: ${JSON.stringify(payload)}\n\n`);
    };

    try {
      const stream = await ai.interactions.create({
        model: 'gemini-helium',
        system_instruction: STREAM_SYSTEM_INSTRUCTION,
        input,
        stream: true,
        store: false,
        generation_config: {
          thinking_level: thinkingLevel,
        },
      });

      for await (const event of stream) {
        if (clientClosed) break;
        if (event.event_type === 'step.delta' && event.delta.type === 'text' && event.delta.text) {
          writeEvent('delta', { text: event.delta.text });
        }
      }
      writeEvent('done', { ok: true });
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Assistant request failed.';
      console.error('Assistant stream error:', msg);
      writeEvent('error', { error: msg });
    } finally {
      if (!res.writableEnded) {
        res.end();
      }
    }
  });

  app.post('/api/assistant', async (req: Request, res: Response) => {
    const uid = await verifyFirebaseIdToken(req);
    if (!uid) {
      res.status(401).json({ error: 'Please sign in to use the Unity assistant.' });
      return;
    }

    if (!process.env.GEMINI_API_KEY) {
      res.status(503).json({
        error: 'Assistant API key is not configured. Check Settings > Secrets in AI Studio.',
      });
      return;
    }

    const { prompt, input, thinkingLevel } = buildAssistantInput((req.body || {}) as AssistantRequestBody);
    if (!prompt) {
      res.status(400).json({ error: 'Please enter a question or code request.' });
      return;
    }

    try {
      const interaction = await ai.interactions.create({
        model: 'gemini-helium',
        system_instruction:
          'You are a fast, expert Unity C# and indie game development assistant inside DDCSAS. ' +
          'Help teammates design gameplay mechanics, fix Unity Console errors, explain concepts clearly, and write clean, ready-to-compile MonoBehaviour scripts compatible with their specified Unity version. ' +
          'Always respond in JSON matching the requested schema. ' +
          'Put your clear explanation and step-by-step Unity Inspector setup tips inside "reply". ' +
          'When providing a new or updated script, put the exact filename (ending in .cs) in "fileName", a clean Unity folder path starting with Assets/Scripts in "folder", and the full ready-to-use C# script in "code". ' +
          'If the developer only asked a general question without needing a script file, leave "fileName", "folder", and "code" as empty strings.',
        input,
        store: false,
        generation_config: {
          thinking_level: thinkingLevel,
        },
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              reply: {
                type: 'string',
                description: 'Clear, helpful explanation and Unity Inspector setup steps.',
              },
              fileName: {
                type: 'string',
                description: 'Optional Unity script filename ending in .cs, or empty string.',
              },
              folder: {
                type: 'string',
                description: 'Optional folder path like Assets/Scripts/Player, or empty string.',
              },
              code: {
                type: 'string',
                description: 'Optional complete Unity C# script code, or empty string.',
              },
            },
            required: ['reply', 'fileName', 'folder', 'code'],
          },
        },
      });

      const rawText = interaction.output_text?.trim() || '';
      let parsed: AssistantStructuredReply;
      try {
        const obj = JSON.parse(rawText) as Partial<AssistantStructuredReply>;
        parsed = {
          reply: typeof obj.reply === 'string' && obj.reply.trim() ? obj.reply.trim() : rawText,
          fileName: typeof obj.fileName === 'string' ? obj.fileName.trim().slice(0, 100) : '',
          folder: typeof obj.folder === 'string' ? obj.folder.trim().slice(0, 120) : '',
          code: typeof obj.code === 'string' ? obj.code.slice(0, 80000) : '',
        };
      } catch {
        parsed = {
          reply: rawText || 'I could not generate a response. Please try again.',
          fileName: '',
          folder: '',
          code: '',
        };
      }

      res.json(parsed);
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Assistant request failed.';
      console.error('Assistant error:', msg);
      res.status(mapGeminiErrorStatus(msg)).json({ error: msg });
    }
  });

  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
        ws: false,
        watch: null,
      },
      appType: 'spa',
    });

    // Vite 8 injects @vite/client even with hmr: false and ws: false in middlewareMode,
    // which still tries to open a WebSocket to port 24678. Keep all helper exports intact
    // (updateStyle, createHotContext, etc.) while disabling the WebSocket connect call.
    app.get('/@vite/client', async (_req: Request, res: Response, next) => {
      try {
        const result = await vite.transformRequest('/@vite/client');
        if (!result?.code) {
          next();
          return;
        }
        const patched = result.code.replace(
          'transport.connect(createHMRHandler(handleMessage));',
          '/* HMR WebSocket disabled in middleware mode */'
        );
        res
          .status(200)
          .set('Content-Type', 'application/javascript; charset=utf-8')
          .set('Cache-Control', 'no-store')
          .send(patched);
      } catch {
        next();
      }
    });

    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (req: Request, res: Response) => {
      if (req.path.startsWith('/api/')) {
        res.status(404).json({ error: 'Not found' });
        return;
      }
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`DDCSAS v1.2 server running on port ${PORT}`);
  });
}

void startServer();
