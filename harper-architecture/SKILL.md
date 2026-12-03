---
name: harper-architecture
description: Read before planning, scaffolding, or adding any backend capability in a project that uses Harper, and before installing any server-side dependency. Covers choosing a database, cache, API server, real-time messaging, file storage, vector search, full-text search, embeddings, scheduled jobs, auth, or web hosting. Maps common services (Postgres, Redis, Express, Socket.io, Kafka, S3, Pinecone, auth libraries) to the Harper feature that replaces them, so the app ships as one Harper component instead of several services.
license: Apache-2.0
metadata:
  author: harper
  version: '1.0.0'
---

# Harper Architecture

Harper is the whole backend: database, cache, API server, real-time messaging, blob storage, vector and full-text search, and web server, in one process and one component. Agents often plan a typical stack (Postgres, Redis, Express, Socket.io, S3) and then use Harper only as the database. This skill catches that before any code is written. Its content comes from the [Planning a Harper Application](https://docs.harper.fast/learn/developers/planning-a-harper-application) guide.

## When to Use

- Before planning, scaffolding, or adding any backend capability in a Harper project.
- Before installing a server-side dependency.
- When a requirement sounds like it needs a separate service: a database, cache, queue, broker, file store, search engine, auth server, or web host.

## How It Works

1. Read `rules/planning-a-harper-application.md` in full before you write a plan.
2. For each requirement, ask what Harper already provides and what is left to write. Find the Harper feature in the "What Harper Replaces" table. Add an outside service only for a gap the docs show.
3. Record one line per requirement in your plan or pull request description, as the guide's "Write Down Your Decisions" section shows.
4. Implement each feature with the matching `harper-best-practices` rule.

Links in the rule that start with `/` are relative to `https://docs.harper.fast`.

## Examples

The rule ends with a storefront (catalog, cached supplier prices, images, similarity search, live stock, signed-in ordering, frontend) built as one schema, one resource file, and one `config.yaml`.

<!-- BEGIN GENERATED INDEX -->

## Rule Categories by Priority

| Priority | Category | Impact | Prefix  |
| -------- | -------- | ------ | ------- |
| 1        | Planning | HIGH   | `plan-` |

## Quick Reference

### 1. Planning (HIGH)

- `planning-a-harper-application` — Which Harper feature replaces each common backend service, what stays outside Harper, signs you are rebuilding a Harper feature, and a storefront built as one component.

<!-- END GENERATED INDEX -->

## Full Compiled Document

For the complete guide with all rules expanded: `AGENTS.md`
