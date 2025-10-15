import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { ListToolsRequestSchema, CallToolRequestSchema } from '@modelcontextprotocol/sdk/types.js';
import { z } from 'zod';
import fs from 'fs/promises';
import path from 'path';

const SERVER_NAME = 'file-mcp-server';
const SERVER_VERSION = '1.0.0';

const baseDir = process.env.FILE_BASE_DIR || process.cwd();

const dirInput = z.object({ dir: z.string().describe('Directory path') });
type DirInput = z.infer<typeof dirInput>;

const readInput = z.object({ filePath: z.string().describe('Path to the file to read') });
type ReadInput = z.infer<typeof readInput>;

const writeInput = z.object({
  filePath: z.string().describe('Path to the file to write'),
  content: z.string().describe('Content to write'),
});

type WriteInput = z.infer<typeof writeInput>;

const deleteInput = z.object({ filePath: z.string().describe('Path to the file to delete') });
type DeleteInput = z.infer<typeof deleteInput>;

const inputFilePathJsonSchema = {
  type: 'object',
  properties: {
    filePath: { type: 'string', description: 'filePath' },
  },
  required: ['filePath'],
} as const;

const dirJsonSchema = {
  type: 'object',
  properties: {
    dir: { type: 'string', description: 'dir' },
  },
  required: ['dir'],
} as const;

const inputFilePathAndContentJsonSchema = {
  type: 'object',
  properties: {
    filePath: { type: 'string', description: 'filePath' },
    content: { type: 'string', description: 'content' },
  },
  required: ['filePath', 'content'],
} as const;

async function listFiles({ dir }: DirInput): Promise<string> {
  const fullPath = path.resolve(baseDir, dir);
  const files = await fs.readdir(fullPath);
  return `Files in "${dir}": ${files.join(', ') || '(none)'}`;
}

async function readFile({ filePath }: ReadInput): Promise<string> {
  const fullPath = path.resolve(baseDir, filePath);
  const data = await fs.readFile(fullPath, 'utf8');
  return `Content of "${filePath}":\n${data}`;
}

async function writeFile({ filePath, content }: WriteInput): Promise<string> {
  const fullPath = path.resolve(baseDir, filePath);
  await fs.writeFile(fullPath, content, 'utf8');
  return `File "${filePath}" written successfully.`;
}

async function deleteFile({ filePath }: DeleteInput): Promise<string> {
  const fullPath = path.resolve(baseDir, filePath);
  await fs.unlink(fullPath);
  return `File "${filePath}" deleted successfully.`;
}

type Tool<InputType = any> = {
  description: string;
  inputSchema: any;
  validate: any;
  execute: (input: InputType) => Promise<string>;
  format: (input: InputType, result: string) => string;
};

const tools: Record<string, Tool> = {
  listFiles: {
    description: 'List all files in a directory',
    inputSchema: dirJsonSchema,
    validate: dirInput,
    execute: listFiles,
    format: (_input, result) => result,
  },
  readFile: {
    description: 'Read the content of a file',
    inputSchema: inputFilePathJsonSchema,
    validate: readInput,
    execute: readFile,
    format: (_input, result) => result,
  },
  writeFile: {
    description: 'Write content to a file (creates or overwrites)',
    inputSchema: inputFilePathAndContentJsonSchema,
    validate: writeInput,
    execute: writeFile,
    format: (_input, result) => result,
  },
  deleteFile: {
    description: 'Delete a file from the filesystem',
    inputSchema: inputFilePathJsonSchema,
    validate: deleteInput,
    execute: deleteFile,
    format: (_input, result) => result,
  },
};

function okJson(text: string) {
  return { content: [{ type: 'text', text }] };
}

function fail(message: string): never {
  throw new Error(message);
}

function listToolsResponse() {
  return {
    tools: Object.entries(tools).map(([name, spec]) => ({
      name,
      description: spec.description,
      inputSchema: spec.inputSchema,
    })),
  };
}

async function callToolResponse(request: { params: { name: string; arguments?: any } }) {
  const { name, arguments: args } = request.params;
  if (!name) fail('Tool name is required');

  const spec = tools[name];
  if (!spec) fail(`Unknown tool: ${name}`);

  const input = spec.validate.parse(args);
  const result = await spec.execute(input);

  return okJson(spec.format(input, result));
}

async function startServer() {
  try {
    const server = new Server({ name: SERVER_NAME, version: SERVER_VERSION }, { capabilities: { tools: {} } });

    server.setRequestHandler(ListToolsRequestSchema, () => listToolsResponse());
    server.setRequestHandler(CallToolRequestSchema, (request) => callToolResponse(request));

    await server.connect(new StdioServerTransport());
  } catch (error) {
    process.exit(1);
  }
}

startServer();
