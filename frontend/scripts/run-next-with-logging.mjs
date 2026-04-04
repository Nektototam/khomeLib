import { spawn } from 'node:child_process';
import {
  createWriteStream,
  existsSync,
  mkdirSync,
  renameSync,
  statSync,
  unlinkSync,
} from 'node:fs';
import { resolve } from 'node:path';
import process from 'node:process';

const [, , command = 'dev', ...forwardedArgs] = process.argv;
const allowedCommands = new Set(['dev', 'build', 'start']);

if (!allowedCommands.has(command)) {
  console.error(`Unsupported Next.js command: ${command}`);
  process.exit(1);
}

const logDir = resolve(process.cwd(), process.env.KHOMELIB_FRONTEND_LOG_DIR ?? './logs');
const maxBytes = parsePositiveInt(process.env.KHOMELIB_FRONTEND_LOG_MAX_BYTES, 5 * 1024 * 1024);
const backupCount = parsePositiveInt(process.env.KHOMELIB_FRONTEND_LOG_BACKUP_COUNT, 5);
const logFilePath = resolve(logDir, `frontend-${command}.log`);
const nextBinPath = resolve(process.cwd(), 'node_modules/next/dist/bin/next');

mkdirSync(logDir, { recursive: true });

let currentSize = existsSync(logFilePath) ? statSync(logFilePath).size : 0;
let stream = createWriteStream(logFilePath, { flags: 'a', encoding: 'utf8' });
let shuttingDown = false;

function parsePositiveInt(rawValue, fallbackValue) {
  const parsedValue = Number.parseInt(rawValue ?? '', 10);
  return Number.isFinite(parsedValue) && parsedValue > 0 ? parsedValue : fallbackValue;
}

function rotateIfNeeded(additionalBytes) {
  if (currentSize + additionalBytes <= maxBytes) {
    return;
  }

  stream.end();

  for (let index = backupCount; index >= 1; index -= 1) {
    const sourcePath = index === 1 ? logFilePath : `${logFilePath}.${index - 1}`;
    const targetPath = `${logFilePath}.${index}`;
    if (!existsSync(sourcePath)) {
      continue;
    }
    if (existsSync(targetPath)) {
      unlinkSync(targetPath);
    }
    renameSync(sourcePath, targetPath);
  }

  stream = createWriteStream(logFilePath, { flags: 'w', encoding: 'utf8' });
  currentSize = 0;
}

function writeLogEntry(channel, message) {
  const normalizedMessage = message.replace(/\r$/, '');
  if (!normalizedMessage) {
    return;
  }

  const line = `[${new Date().toISOString()}] [${channel}] ${normalizedMessage}\n`;
  const byteLength = Buffer.byteLength(line);
  rotateIfNeeded(byteLength);
  stream.write(line);
  currentSize += byteLength;
}

function flushBufferedLine(channel, bufferedValue) {
  const tail = bufferedValue.replace(/\r$/, '');
  if (tail) {
    writeLogEntry(channel, tail);
  }
}

function pipeStream(childStream, channel, destination) {
  let bufferedValue = '';
  childStream.setEncoding('utf8');

  childStream.on('data', (chunk) => {
    destination.write(chunk);
    bufferedValue += chunk;

    let newlineIndex = bufferedValue.indexOf('\n');
    while (newlineIndex !== -1) {
      const line = bufferedValue.slice(0, newlineIndex);
      writeLogEntry(channel, line);
      bufferedValue = bufferedValue.slice(newlineIndex + 1);
      newlineIndex = bufferedValue.indexOf('\n');
    }
  });

  childStream.on('end', () => {
    flushBufferedLine(channel, bufferedValue);
  });
}

function shutdown(exitCode) {
  if (shuttingDown) {
    return;
  }
  shuttingDown = true;
  writeLogEntry('SYSTEM', `Next process exited with code=${exitCode}`);
  stream.end(() => {
    process.exit(exitCode);
  });
}

writeLogEntry(
  'SYSTEM',
  `Launching Next.js command=${command} cwd=${process.cwd()} args=${JSON.stringify(forwardedArgs)}`,
);

const child = spawn(process.execPath, [nextBinPath, command, ...forwardedArgs], {
  cwd: process.cwd(),
  env: process.env,
  stdio: ['inherit', 'pipe', 'pipe'],
});

pipeStream(child.stdout, 'STDOUT', process.stdout);
pipeStream(child.stderr, 'STDERR', process.stderr);

child.on('error', (error) => {
  writeLogEntry('ERROR', `Failed to launch Next.js: ${error.stack ?? error.message}`);
  shutdown(1);
});

child.on('exit', (code, signal) => {
  if (signal) {
    writeLogEntry('SYSTEM', `Next process exited due to signal=${signal}`);
  }
  shutdown(code ?? 1);
});

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => {
    writeLogEntry('SYSTEM', `Received ${signal}, forwarding to Next.js child process.`);
    child.kill(signal);
  });
}
