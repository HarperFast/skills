// Shared manifest loading and skill metadata, used by both the generator
// (generate-rules.mjs) and the validator (validate-generated.mjs).

import fs from 'node:fs/promises';
import path from 'node:path';
import process from 'node:process';
import yaml from 'js-yaml';

// Each entry describes a skill directory. Add new skills here as they are
// introduced (Story 5 in docs/plans-archive/docs-driven-skills.md describes the
// multi-skill case).
export const SKILLS = [
	{
		dir: 'harper-best-practices',
		manifestFile: 'rules.manifest.yaml',
		rulesDir: 'rules',
		skillFile: 'SKILL.md',
		agentsFile: 'AGENTS.md',
		// H1 title and lead paragraph of the assembled AGENTS.md, per skill.
		agentsTitle: 'Harper Best Practices',
		agentsLead:
			'Guidelines for building scalable, secure, and performant applications on Harper. These practices cover everything from initial schema design to advanced deployment strategies.',
	},
	{
		dir: 'harper-mcp',
		manifestFile: 'rules.manifest.yaml',
		rulesDir: 'rules',
		skillFile: 'SKILL.md',
		agentsFile: 'AGENTS.md',
		agentsTitle: 'Harper MCP',
		agentsLead:
			"Guidelines for exposing a Harper instance as a Model Context Protocol (MCP) server and for building the tools, prompts, and resources AI clients consume. Harper implements MCP Streamable HTTP (spec rev 2025-06-18) with two independent profiles: `application` (your app's surface) and `operations` (Harper administration).",
	},
	{
		dir: 'harper-local-dev',
		manifestFile: 'rules.manifest.yaml',
		rulesDir: 'rules',
		skillFile: 'SKILL.md',
		agentsFile: 'AGENTS.md',
		agentsTitle: 'Harper Local Development',
		agentsLead:
			'Guidelines for running and managing Harper on a developer machine: isolated dev instances, parallel instances across git worktrees, and the local tooling around them.',
	},
	{
		dir: 'harper-architecture',
		manifestFile: 'rules.manifest.yaml',
		rulesDir: 'rules',
		skillFile: 'SKILL.md',
		agentsFile: 'AGENTS.md',
		agentsTitle: 'Harper Architecture',
		agentsLead:
			'Guidance for deciding what to build on Harper before any code is written: which common services (databases, caches, API servers, brokers, file stores, vector search, auth) Harper already provides, so an app ships as one component instead of several services. Links that start with `/` are relative to https://docs.harper.fast.',
	},
];

// Display labels for categories, used when assembling AGENTS.md. The manifest
// stores the short enum (schema/api/logic/ops); these are the human headings.
export const CATEGORY_LABELS = {
	schema: 'Schema & Data Design',
	api: 'API & Communication',
	logic: 'Logic & Extension',
	ops: 'Infrastructure & Ops',
	// harper-mcp categories
	setup: 'Setup & Connection',
	tools: 'Tools & Prompts',
	resources: 'Resources',
	security: 'Operations & Security',
	// harper-local-dev categories
	instances: 'Dev Instances',
	// harper-architecture categories
	planning: 'Planning',
};

export const VALID_MODES = new Set(['generate', 'direct', 'synthesized']);
export const VALID_CATEGORIES = new Set(Object.keys(CATEGORY_LABELS));
export const VALID_SOURCE_ROLES = new Set(['primary', 'supplemental']);

// Load and parse a skill's manifest YAML. Throws on read/parse failure.
export async function loadManifest(skill) {
	const manifestPath = path.join(process.cwd(), skill.dir, skill.manifestFile);
	const raw = await fs.readFile(manifestPath, 'utf-8');
	return yaml.load(raw);
}

// Manifest rules in display order: by category priority, then order within
// the category. Returns a new array; does not mutate the manifest.
export function sortedRules(manifest) {
	return [...manifest.rules].sort((a, b) => {
		if (a.priority !== b.priority) return a.priority - b.priority;
		return a.order - b.order;
	});
}

// Normalize a manifest source entry to a `path[#section]` string. Used both
// for writing frontmatter metadata.sources and for reconciling it.
export function normalizeSource(source) {
	if (typeof source === 'string') return source;
	if (!source || typeof source.path !== 'string') return null;
	return source.section ? `${source.path}#${source.section}` : source.path;
}
