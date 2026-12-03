# Harper Agent Skills

This repository provides specialized "skills" for AI agents (like Cursor, Windsurf, or Junie) to build better applications on [Harper](https://harper.fast/).

## Installation

### GH Skills

Make sure you have the GitHub CLI installed, then you can `skill add` and `skill update` these skills:

```
brew install gh
gh skill add harperfast/skills
gh skill update
```

### NPX Skills

Add these skills to your local project using the [skills](https://skills.sh/) CLI:

```bash
npx skills add harperfast/skills
```

Re-run this command later if you want to get the latest updates from us.

### Manual Installation

If your corporate network prevents the `skills` CLI from downloading the skills, you can install them manually:

1.  Download the repository as a ZIP file from [GitHub](https://github.com/HarperFast/skills) (Code > Download ZIP).
2.  Extract the contents of the ZIP file.
3.  Copy the skill folders (e.g., `harper-best-practices`) into your project's agent configuration directory:
    - **Junie, Cursor, Windsurf:** `.agent/skills`
    - **Claude Desktop:** `.claude/skills`
    - **Other Agents:** Refer to your agent's documentation for its skills/rules directory.

## Available Skills

### [Harper Architecture](harper-architecture/SKILL.md)

Deciding what to build on Harper before writing code. Covers:

- A mapping from common services (Postgres, Redis, Express, Socket.io, S3, Pinecone) to the Harper feature that replaces them.
- What stays outside Harper, and signs you are rebuilding a Harper feature.
- A worked storefront built as one component.

Generated from the [Planning a Harper Application](https://docs.harper.fast/learn/developers/planning-a-harper-application) guide.

### [Harper Best Practices](harper-best-practices/SKILL.md)

Comprehensive guidelines for building, extending, and deploying Harper applications. Covers:

- Schema design and relationships.
- Automatic REST and WebSocket APIs.
- Custom resources and table extensions.
- Advanced features like Vector Indexing and Caching.

### [Harper Local Development](harper-local-dev/SKILL.md)

Running Harper on a developer machine. Covers:

- Running several Harper dev instances side by side, one per git worktree or agent session.
- Per-instance loopback addresses and data roots, with a ready-to-copy `npm run dev` wrapper.

### [Harper MCP](harper-mcp/SKILL.md)

Comprehensive guide to Harper's Model Context Protocol (MCP) interface. Covers:

- Enabling the MCP server profiles and connecting AI clients.
- Automatic CRUD verb tools and custom `mcpTools` / `mcpPrompts` / `mcpResources`.
- The resources surface (`harper://`, `harper+rest://`, custom URIs and templates).
- Rate limiting, durable quotas, and the security model for public endpoints.

## How it Works

These skills are structured to be easily consumed by Large Language Models (LLMs) and AI agents. For a technical overview of how agents use these files, see [AGENTS.md](AGENTS.md).
