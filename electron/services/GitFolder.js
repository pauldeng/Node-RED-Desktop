// "Open Git folder": <project>/projects/<name> is a link to the clone of the user, and Node-RED uses it as
// its project. The clone belongs to the user: the app changes only package.json in it, and never deletes it.
import { execFile } from 'node:child_process';
import { createDecipheriv, createHash, randomBytes } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { promisify } from 'node:util';
import { isIn, sharesAppData } from './ProjectTransfer.js';
import { replaceFile } from './Settings_file.js';

const git = (...args) => promisify(execFile)('git', args, { windowsHide: true });
export const gitInstalled = () => git('--version').then(() => true, () => false);

async function readJson(folder, file) {
  const text = await fs.readFile(path.join(folder, file), 'utf8').catch(error => {
    if (error.code === 'ENOENT') return null;
    throw error;
  });
  if (text === null) return {};
  try {
    return { text, data: JSON.parse(text.replace(/^﻿/, '')) };
  } catch {
    throw new Error(`${file} is not valid JSON. Correct it with your Git tool.`);
  }
}

// Node-RED loads and saves flows only if package.json names these two files.
async function readNames(folder) {
  const { data } = await readJson(folder, 'package.json');
  const names = data?.['node-red']?.settings ?? {};
  const valid = file => typeof file === 'string' && file && isIn(folder, path.join(folder, file)) ? file : undefined;
  return { flowFile: valid(names.flowFile), credentialsFile: valid(names.credentialsFile) };
}

async function findFlowFiles(folder) {
  const names = (await fs.readdir(folder)).filter(name => name.endsWith('.json') && !name.startsWith('.'));
  const files = await Promise.all(names.map(async name => Array.isArray((await readJson(folder, name).catch(() => ({}))).data) && name));
  return files.filter(Boolean);
}

// Reads what the form needs. It changes nothing.
export async function inspectGitFolder(folder, selected) {
  const real = await fs.realpath(folder);
  if (real.startsWith('\\\\')) throw new Error('The app cannot use a network folder. Select a folder on a local drive.');
  if (!path.basename(real)) throw new Error('The app cannot use a full drive. Select a folder on it.'); // The link needs a name.
  if (await sharesAppData(folder)) throw new Error('The Git folder must not contain the Node-RED folder of this app or be in it.');
  const top = await git('-C', folder, 'rev-parse', '--show-toplevel').catch(error => { throw new Error(`Git cannot use this folder. ${error.stderr || error.message}`); });
  if (path.relative(real, await fs.realpath(top.stdout.trim()))) throw new Error(`Select the top folder of your clone: ${top.stdout.trim()}`);

  const names = await readNames(folder);
  const flowFiles = await findFlowFiles(folder);
  if (names.flowFile && !flowFiles.includes(names.flowFile)) flowFiles.unshift(names.flowFile);
  if (!flowFiles.length) flowFiles.push('flows.json'); // Node-RED makes it at the first Deploy.

  const flowFile = selected || names.flowFile || (flowFiles.length === 1 ? flowFiles[0] : '');
  const info = { folder, name: path.basename(real).replace(/[^\w\-. ]/g, '_'), flowFiles, flowFile };
  if (!flowFile) return info;

  if (!flowFiles.includes(flowFile)) throw new Error('Select a flow file from the list.');
  const { text, data } = await readJson(folder, flowFile);
  if (text !== undefined && !Array.isArray(data)) throw new Error(`${flowFile} is not a flow file.`);

  const { dir, name, ext } = path.posix.parse(flowFile);
  const credentialsFile = (flowFile === names.flowFile && names.credentialsFile) || path.posix.join(dir, `${name}_cred${ext}`);
  const credentials = (await readJson(folder, credentialsFile)).data ?? {};
  if (Array.isArray(credentials)) throw new Error(`${credentialsFile} must be a credentials file, but it contains flows. Node-RED would replace it.`);
  return {
    ...info,
    credentialsFile,
    encrypted: typeof credentials.$ === 'string' && credentials.$,
    plainText: !('$' in credentials) && Object.keys(credentials).length > 0,
    addNames: flowFile !== names.flowFile || credentialsFile !== names.credentialsFile,
    newKey: randomBytes(32).toString('hex')
  };
}

// The same method as Node-RED (nodes/credentials.js).
function checkKey(key, encrypted, file) {
  try {
    const decipher = createDecipheriv('aes-256-ctr', createHash('sha256').update(key).digest(), Buffer.from(encrypted.slice(0, 32), 'hex'));
    JSON.parse(decipher.update(encrypted.slice(32), 'base64', 'utf8') + decipher.final('utf8'));
  } catch {
    throw new Error(`This key does not open ${file}. Enter its original key.`);
  }
}

// Adds the two names to package.json and keeps its other data and its format.
async function addNames(folder, { name, flowFile, credentialsFile }) {
  const { text = '\n', data = { name, version: '0.0.1', dependencies: {} } } = await readJson(folder, 'package.json');
  data['node-red'] = { ...data['node-red'], settings: { ...data['node-red']?.settings, flowFile, credentialsFile } };
  const next = JSON.stringify(data, null, text.match(/^[ \t]+/m)?.[0] ?? 4) + text.match(/\s*$/)[0];
  await replaceFile(path.join(folder, 'package.json'), text.includes('\r\n') ? next.replace(/\r?\n/g, '\r\n') : next);
}

// Checks the choices of the user, and returns the project settings for this folder.
export async function openGitFolder({ gitFolder, git: { flowFile, key } }, others) {
  const real = await fs.realpath(gitFolder);
  for (const other of others.filter(p => p.gitFolder)) {
    const used = await fs.realpath(other.gitFolder).catch(() => other.gitFolder);
    if (!path.relative(used, real)) throw new Error(`The project "${other.name}" already uses this Git folder.`);
  }

  const info = await inspectGitFolder(gitFolder, flowFile);
  if (!info.flowFile) throw new Error('Select the flow file in the Git folder.');
  if (info.encrypted) checkKey(key ?? '', info.encrypted, info.credentialsFile);
  if (info.addNames) await addNames(gitFolder, info);
  return { flowFile: info.name, credentialSecret: key || undefined };
}

// Before the start of a project: without this, Node-RED shows an empty editor, or can replace the flow file.
export async function prepareGit({ gitFolder, settings }) {
  if (settings.editorTheme?.projects?.enabled !== true) return;
  if (!await gitInstalled()) throw new Error('Git is not installed. This project uses Git.');
  if (!gitFolder) return;

  const real = await fs.realpath(gitFolder).catch(() => { throw new Error(`The Git folder is missing: ${gitFolder}`); });
  const { flowFile, credentialsFile } = await readNames(gitFolder);
  if (!flowFile || !credentialsFile) {
    throw new Error(`${path.join(gitFolder, 'package.json')} must contain the names of the flow file and the credentials file, for example: "node-red": {"settings": {"flowFile": "flows.json", "credentialsFile": "flows_cred.json"}}`);
  }

  const link = path.join(settings.userDir, 'projects', settings.flowFile);
  if (await fs.realpath(link).catch(() => null) === real) return;
  const old = await fs.lstat(link).catch(() => null);
  if (old && !old.isSymbolicLink()) throw new Error(`The app cannot make its link to the Git folder, because this already exists: ${link}`);
  if (old) await fs.unlink(link);
  await fs.mkdir(path.dirname(link), { recursive: true });
  await fs.symlink(gitFolder, link, 'junction'); // Only Windows uses "junction". It needs no admin rights.
}
