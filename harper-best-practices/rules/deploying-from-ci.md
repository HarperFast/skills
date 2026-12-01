---
name: deploying-from-ci
description: >-
  How to deploy a Harper application from GitHub Actions with OIDC trusted
  publishing, so CI stores no Harper credential, including the one-command setup
  with `harper deploy setup=true provider=github-actions`, and the Actions event
  policy a public repository needs for PR previews.
metadata:
  mode: generate
  sources:
    - reference/v5/cli/commands.md#GitHub Actions deploys (OIDC)
    - >-
      learn/developers/deploying-from-ci.md#Let the workflow authenticate with
      OIDC
    - >-
      learn/developers/deploying-from-ci.md#Path A: deploy a tagged release from
      your repository
    - >-
      learn/developers/deploying-from-ci.md#Give Harper a durable credential for
      a private source
    - >-
      learn/developers/deploying-from-ci.md#Path B: build in CI, publish to
      GitHub Packages, deploy the artifact
    - learn/developers/deploying-from-ci.md#Check the deployment record
    - learn/developers/deploying-from-ci.md#Operational notes
    - >-
      learn/developers/deploying-from-ci.md#Public repositories: allow
      `pull_request_target`
    - reference/v5/cli/authentication.md#Workload identity (OIDC)
    - >-
      reference/v5/operations-api/operations.md#Policy specificity for GitHub
      Actions
    - reference/v5/operations-api/operations.md#`list_oidc_trust`
    - reference/v5/operations-api/operations.md#`drop_oidc_trust`
  sourceCommit: d5093acc40fd0df19805919fca0add4a6487f41b
  inputHash: 11753acd02d26511
---

# Deploying a Harper Application from GitHub Actions with OIDC

Instructions for the agent to follow when deploying a Harper application from GitHub Actions using OIDC trusted publishing, so no Harper credential is stored in CI.

## When to Use

Apply this rule when wiring up a GitHub Actions workflow to deploy a Harper application without storing a `HARPER_CLI_REFRESH_TOKEN` or any other durable Harper credential in CI. Use it when setting up a new pipeline, rotating trust policies, or enabling PR previews in a public repository.

## How It Works

### 1. One-command setup (branch-triggered deploys)

Run once from the project's checkout, signed in as a `super_user`:

```bash
harper login https://my-cluster.example.com:9925
harper deploy setup=true provider=github-actions project=my-app
```

If your workflow file is not `.github/workflows/deploy.yaml`, pass `workflow=` explicitly — otherwise the policy pins `deploy.yaml` and runs of your workflow can't match it:

```bash
harper deploy setup=true provider=github-actions project=my-app workflow=.github/workflows/deploy.yml
```

The command does the following automatically:

1. Resolves the GitHub repository's numeric id and canonical name from the `origin` remote (or `repo=<owner>/<name>`). Pass `repository_id=<id>` when neither `gh` nor the public API can answer (e.g., a private repo without `gh`).
2. Validates the workflow file: it must be able to run on `main` (or `branch=`), run a job in the `production` environment (or `environment=`), and grant `id-token: write`. A workflow that can never match stops setup before anything is written.
3. Creates a role and a user named `<project>-ci-deploy` with permissions limited to `deploy_component`, `get_deployment`, `get_job`, and `registration_info`, plus the trust policy `github-actions-<project>`.
4. Reads the policy back and compares it claim by claim with what it intended to write.
5. Sets the repository's `HARPER_CLI_TARGET` variable via `gh` if one doesn't already exist.

**Only creates — never updates.** Running setup again leaves the cluster and variable unchanged. A role, user, or policy that already exists but differs stops setup before writing. To replace a policy:

```bash
harper drop_oidc_trust id=github-actions-<project>
# then run setup again
```

To revoke pipeline access:

```bash
harper drop_oidc_trust id=github-actions-<project>
harper alter_user username=<project>-ci-deploy active=false
```

`drop_oidc_trust` stops new runs. `alter_user active=false` also invalidates tokens already issued (which last one hour).

> **Tag-triggered deploys cannot use `setup`.** The policy setup writes pins `workflow_ref` to a branch. A workflow that deploys on tags needs a policy written by hand (see [Manual trust policy](#2-manual-trust-policy-tag-triggered-deploys) below). See also [deploying-to-harper-fabric.md](deploying-to-harper-fabric.md) for cluster-level deployment context.

---

### 2. Manual trust policy (tag-triggered deploys)

Create a deploy-only role and user. Note that `restart_service` is not needed — Harper starts the rolling restart's job itself. The password is required to create the user but a GitHub Actions pipeline never uses it, so this command discards it:

```bash
harper add_role role=ci_deploy permission='{"operations":["deploy_component","get_job","get_deployment","registration_info"]}'
harper add_user username=ci-deploy role=ci_deploy active=true password="$(openssl rand -base64 32)"
```

Add a trust policy pinning `repository_id`, `workflow_path`, and `environment` (not `workflow_ref`, because the tag is unknown at policy-write time):

```bash
harper add_oidc_trust \
  id=my-app-release \
  issuer=https://token.actions.githubusercontent.com \
  audience=https://my-cluster.example.com:9925/ \
  user=ci-deploy \
  claims='{"repository_id":"67890","workflow_path":"my-org/my-app/.github/workflows/deploy.yml","environment":"production"}'
```

Key claim rules:

| Requirement            | Satisfied by one of                                                      | Left open otherwise                             |
| ---------------------- | ------------------------------------------------------------------------ | ----------------------------------------------- |
| **Pin the repository** | `repository_id`, `repository`                                            | Any repository                                  |
| **Pin the workflow**   | `workflow_ref`, `workflow_path`, `job_workflow_ref`, `job_workflow_path` | Any workflow in that repository                 |
| **Gate the ref**       | `workflow_ref`, `ref`, `environment`                                     | Any branch that can be pushed to the repository |

- **`repository_id`** — immutable; survives renames. Look it up with `gh api repos/my-org/my-app --jq .id`.
- **`workflow_path`** — derived from `workflow_ref` by removing the `@<ref>` suffix; format is `<owner>/<repo>/<path>`.
- **`workflow_ref`** pins workflow and ref together. Use for branch-triggered deploys, e.g. `my-org/my-app/.github/workflows/deploy.yml@refs/heads/main`.
- **`environment`** is the ref gate — without it, anyone who can push a branch can run the pinned workflow on it and mint a token. In the repository's **Settings → Environments → production**, set **Deployment branches and tags** to the `v*` tag pattern.
- `audience` must be the exact target URL with its port and a **trailing slash**.
- `ref_type: tag` is not accepted as a ref gate, `sub` is not accepted as a pin, and `job_workflow_ref` pins the workflow without gating the ref. `pull_request_target` runs are denied unless the policy constrains `event_name` (and in a public repository, GitHub's default policy blocks such runs unless you allow them — see [Allow `pull_request_target`](#5-allow-pull_request_target-in-public-repositories) below).

Store the target as a repository variable (not a secret):

```bash
gh variable set HARPER_CLI_TARGET --repo my-org/my-app --body https://my-cluster.example.com:9925/
```

---

### 3. How OIDC authentication works in the workflow

A job with `id-token: write` can request a GitHub identity token. The Harper CLI trades it for a one-hour operation token when all four conditions hold:

1. The job declares `permissions: id-token: write`.
2. `HARPER_CLI_TARGET` equals the policy's `audience` (with port and trailing slash).
3. The run matches the policy's claims (repository, workflow, branch/environment).
4. **Nothing else is configured to authenticate.** `auth_username=`/`auth_password=`, credentials in the target URL, `HARPER_CLI_USERNAME`/`HARPER_CLI_PASSWORD`, `HARPER_CLI_REFRESH_TOKEN` or `HARPER_CLI_OPERATION_TOKEN`, and a saved `harper login` all outrank the exchange.

Nothing in the workflow names the policy. Every `harper` command in the job (`harper deploy`, `harper get_job`, etc.) authenticates through it automatically.

The exchange runs only when GitHub sets `ACTIONS_ID_TOKEN_REQUEST_URL` and `ACTIONS_ID_TOKEN_REQUEST_TOKEN`, which it does for a job that declares `permissions: id-token: write`. Without them, the CLI falls through to its other credential sources rather than reporting a failure.

On success the CLI prints to stderr which policy authenticated it and as whom:

```
Requesting a GitHub Actions identity token for https://my-instance.harperdb.io:9925/...
Authenticated as 'ci-deploy' via OIDC trust policy 'my-app-prod'.
```

Diagnose a rejected exchange with `list_oidc_trust` and the instance's `oidc-trust` log — the server deliberately does not report which check failed.

---

### 4. Inspect and manage trust policies

**List all policies** (including disabled ones) — `super_user` only:

```bash
harper list_oidc_trust
```

Returns `{ "policies": [ ... ] }`. Each entry includes `id`, `issuer`, `audience`, `claims`, `user`, `operations`, `enabled`, `invalid_reason`, `exchangeable`, `updated_by`, and timestamps.

Check `invalid_reason` first when diagnosing a rejected exchange — it is set when the policy is malformed or the user it names was deleted or deactivated. When two exchangeable policies can match the same token but give it a different user or operations, both carry `invalid_reason` naming the rival.

**Drop a policy** — `super_user` only:

```bash
harper drop_oidc_trust id=my-app-prod
```

Fails with `404` if no policy has that `id`. Does not revoke tokens already issued — also run `alter_user` to stop an in-flight token.

---

### 5. Allow `pull_request_target` in public repositories

From December 2, 2026, GitHub blocks `pull_request_target` by default in public repositories. Harper's preview trust model requires the workflow to run from the copy on the default branch, and its trust policies pin `event_name: pull_request_target`, so switching to `pull_request` is not an option.

**With `harper preview setup`** in a public repository, pass `actions_policy=true` to let setup create the policy automatically. Setup never changes an existing policy; one that blocks the event, or one for the workflow that is turned off, is reported with what to change. Check **Settings → Actions → Policy insights** to see workflow runs that were blocked (or would be blocked while a policy is in `evaluate` mode).

**By hand via `gh` CLI** (repository administrator with `repo` scope):

```bash
gh api --method POST 'repos/my-org/my-app/actions/policies' \
  -H 'X-GitHub-Api-Version: 2026-03-10' \
  --input - <<'EOF'
{
  "name": "Allow Harper previews",
  "enforcement": "active",
  "conditions": {
    "workflow_path": {
      "include": [".github/workflows/preview.yaml"],
      "exclude": []
    }
  },
  "rules": [
    {
      "type": "restrict_action_events",
      "parameters": {
        "allowed_events": ["pull_request_target"]
      }
    }
  ]
}
EOF
```

**In the repository UI**: **Settings → Actions → Policies** → create a policy with **Enforcement status: Active**, target `.github/workflows/preview.yaml`, enable **Restrict events**, add `pull_request_target` to **Allowed events**.

`restrict_action_events` acts as an allowlist for the targeted workflow only. Add every other event the file runs on. Policies layer across repository, organization, and enterprise levels, so an organization or enterprise policy can still block the event even when a repository policy allows it.

For an organization policy, `POST /orgs/<org>/actions/policies` takes the same `rules` and `workflow_path` plus a repository condition: `repository_name` (for example `{ "include": ["<repo>"], "exclude": [] }`), `repository_id`, or `repository_property`.

---

### 6. Give Harper a durable credential for a private source

Skip this section if your repository is public or your package is on a public registry.

Harper keeps the credential (encrypted, in the secrets store) with the component's configuration so that later installs — a new node joining the cluster, a reinstall after a restore — can fetch the package again. Use a durable token, not your workflow's ephemeral `GITHUB_TOKEN`.

For a private repository (git-tag deploys), store a fine-grained personal access token with **Contents: read-only** permission. For GitHub Packages, store a durable token with the `read:packages` scope:

```bash
# For a private repository:
harper deploy setup=true provider=github project=my-app

# For GitHub Packages:
harper deploy setup=true provider=npm project=my-app registry=https://npm.pkg.github.com scope=@my-org
```

The name is derived from the component and the host: `deploy.my-app.git.github.com` for the repository, and `deploy.my-app.npm.pkg.github.com` for GitHub Packages. The workflows reference it by that name — the token never appears in your pipeline.

---

## Examples

### Path A — deploy a tagged release (`v1.2.3`) from the repository

Push a semver tag (`v1.2.3`), and every node clones and installs that commit. `by_ref=true` deploys `git+https://github.com/<owner>/<repo>.git#<sha>`, where the SHA is the commit the tag points to (`GITHUB_SHA`), and every node clones that exact commit even if the tag is moved later. Pass `ref=<sha>` to deploy a different commit. If this repository needs a build step to be runnable, use Path B instead — don't reach for `install_allow_scripts`.

```yaml
# .github/workflows/deploy.yml
name: Deploy to Harper
on:
  push:
    tags: ['v*']

jobs:
  deploy:
    runs-on: ubuntu-latest
    environment: production
    permissions:
      contents: read
      id-token: write
    env:
      HARPER_CLI_TARGET: ${{ vars.HARPER_CLI_TARGET }}
    steps:
      - uses: actions/checkout@v7
        with:
          persist-credentials: false
      - uses: actions/setup-node@v7
        with:
          node-version: 26
      - run: npm install --global harper@^5.3
      - name: Deploy the tagged commit
        run: harper deploy project=my-app by_ref=true restart=rolling json=true > deploy.json
      - name: Wait for every node to take the release
        run: |
          # From v5.4.0 a certified rolling deploy waited for every node itself.
          [ "$(jq -r '.rollout.status // empty' deploy.json)" != success ] || exit 0
          JOB_ID=$(jq -r '.restartJobId // empty' deploy.json)
          [ -n "$JOB_ID" ] || { echo "The rolling deploy returned no restartJobId"; exit 1; }
          LAST="could not be read"
          for attempt in $(seq 60); do
            sleep 10
            harper get_job id="$JOB_ID" json=true > job.json || continue
            case $(jq -r '.[0].status // "MISSING"' job.json) in
              COMPLETE) exit 0 ;;
              ERROR) jq -r '.[0].message' job.json; exit 1 ;;
              MISSING) LAST="was not on the node that answered; its outcome is unknown" ;;
              *) LAST="was still running" ;;
            esac
          done
          echo "After 60 polls, job $JOB_ID $LAST"
          exit 1
```

For a private repository, add `credential=true` to the deploy command.

### Path B: build in CI, publish to GitHub Packages, deploy the artifact

Give `package.json` a scoped name and `"publishConfig": { "registry": "https://npm.pkg.github.com" }`:

```json
{
	"name": "@my-org/my-app",
	"version": "1.2.3",
	"publishConfig": { "registry": "https://npm.pkg.github.com" },
	"files": ["config.yaml", "schema.graphql", "dist/"]
}
```

The deploy installs the version the tag names, and `npm publish` publishes the version in `package.json`, so they must agree: `npm version 1.2.3` sets one and creates the other as `v1.2.3`.

```yaml
# .github/workflows/deploy.yml
name: Build, publish, and deploy to Harper
on:
  push:
    tags: ['v*']

jobs:
  publish:
    runs-on: ubuntu-latest
    permissions:
      contents: read
      packages: write
    steps:
      - uses: actions/checkout@v7
        with:
          persist-credentials: false
      - uses: actions/setup-node@v7
        with:
          node-version: 26
          registry-url: https://npm.pkg.github.com
          scope: '@my-org'
      - run: npm ci
        env:
          NODE_AUTH_TOKEN: ${{ secrets.GITHUB_TOKEN }}
      - run: npm run build
      - run: npm test
      - name: Publish to GitHub Packages
        run: npm publish
        env:
          NODE_AUTH_TOKEN: ${{ secrets.GITHUB_TOKEN }}

  deploy:
    needs: publish
    runs-on: ubuntu-latest
    environment: production
    permissions:
      id-token: write
    env:
      HARPER_CLI_TARGET: ${{ vars.HARPER_CLI_TARGET }}
    steps:
      - uses: actions/setup-node@v7
        with:
          node-version: 26
      - run: npm install --global harper@^5.3
      - name: Deploy the published version
        run: |
          harper deploy project=my-app package="@my-org/my-app@${GITHUB_REF_NAME#v}" \
            credentials='[{"registry":"https://npm.pkg.github.com","scope":"@my-org","secret":"deploy.my-app.npm.pkg.github.com"}]' \
            restart=rolling json=true > deploy.json
      - name: Wait for every node to take the release
        run: |
          [ "$(jq -r '.rollout.status // empty' deploy.json)" != success ] || exit 0
          JOB_ID=$(jq -r '.restartJobId // empty' deploy.json)
          [ -n "$JOB_ID" ] || { echo "The rolling deploy returned no restartJobId"; exit 1; }
          LAST="could not be read"
          for attempt in $(seq 60); do
            sleep 10
            harper get_job id="$JOB_ID" json=true > job.json || continue
            case $(jq -r '.[0].status // "MISSING"' job.json) in
              COMPLETE) exit 0 ;;
              ERROR) jq -r '.[0].message' job.json; exit 1 ;;
              MISSING) LAST="was not on the node that answered; its outcome is unknown" ;;
              *) LAST="was still running" ;;
            esac
          done
          echo "After 60 polls, job $JOB_ID $LAST"
          exit 1
```

The workflow has two jobs so the job that can request an identity token runs none of your code. `publish` installs, builds, tests, and publishes with `contents: read` and `packages: write` only — it can't request an identity token. `deploy` runs once `publish` has finished (`needs: publish`), holds the `production` environment and `id-token: write`, and installs only the Harper CLI. Only the `deploy` job names the environment, so only its token carries the `environment` claim the policy requires.

### Organization-wide `pull_request_target` policy

```bash
gh api --method POST 'orgs/my-org/actions/policies' \
  -H 'X-GitHub-Api-Version: 2026-03-10' \
  --input - <<'EOF'
{
  "name": "Allow Harper previews",
  "enforcement": "active",
  "conditions": {
    "repository_name": {
      "include": ["my-app"],
      "exclude": []
    },
    "workflow_path": {
      "include": [".github/workflows/preview.yaml"],
      "exclude": []
    }
  },
  "rules": [
    {
      "type": "restrict_action_events",
      "parameters": {
        "allowed_events": ["pull_request_target"]
      }
    }
  ]
}
EOF
```

## Notes

- **`load-balanced` cluster URLs and rolling deploys**: Harper does not replicate jobs, so only the node that received the deploy knows the rolling job. Through a load-balanced URL, at least one `get_job` poll must reach that node. If your load balancer routes polls to a different node than the deploy, use one node's own URL for both the deploy and the wait, and as the trust policy's `audience`.
- **`HARPER_CLI_REFRESH_TOKEN` must be absent.** Any configured credential — including `HARPER_CLI_REFRESH_TOKEN`, `HARPER_CLI_USERNAME`/`HARPER_CLI_PASSWORD`, or a saved `harper login` — outranks the OIDC exchange. Remove stored credentials before enabling OIDC.
- **`.[0].status`** is the path `get_job` returns for a job's status in its JSON array response.
- **`restartJobId`** is the field in `deploy.json` that identifies the rolling restart job to poll.
- **`registration_info`** is required in the deploy role — without it, the cluster logs a refused operation on every run (the deploy still works).
- **`get_deployment`** is required — without it, `harper deploy restart=rolling` fails with `403` when waiting for every node.
- **`deploy_component`** is the core deploy operation; `get_job` is needed for the wait-step polling pattern.
- **`invalid_reason`** on a `list_oidc_trust` entry means the policy cannot authenticate anyone — check it first when diagnosing a rejected exchange.
- **`token.actions.githubusercontent.com`** is the required `issuer` value for all GitHub Actions OIDC policies.
- **`persist-credentials: false`** keeps the job's `GITHUB_TOKEN` out of `.git/config`, where `actions/checkout` otherwise leaves it for every later step. From v6 it saves the token in a file under `$RUNNER_TEMP` rather than in `.git/config`, which `harper deploy` uploads with the checkout, but later steps can still read it.
- **`harper@^5.3`** pins the CLI major version; 5.3 is the first version that authenticates with the identity token.
- **`by_ref=true`** deploys `git+https://github.com/<owner>/<repo>.git#<sha>` using `GITHUB_SHA` — every node clones that exact commit even if the tag moves.
- **`credential=true`** attaches the stored git credential (e.g., `deploy.my-app.git.github.com`) for private repository deploys.
- **`environment: production`** on the job puts the `environment` claim into the identity token — required for the trust policy to match.
- **Deployment branches and tags**: set this to `v*` in **Settings → Environments → production** to restrict which refs can use the environment gate.
- **`add_oidc_trust` replaces a policy with the same id**, so setup checks for conflicts just before writing. A policy with the same id created by another super user in that moment could still be overwritten.
- **`alter_user`** (`alter_user username=<project>-ci-deploy active=false`) stops tokens already issued, not just future exchanges.
- **`drop_oidc_trust`** stops future exchanges but does not revoke tokens already minted — combine with `alter_user` when responding to a suspected compromise.
- **`replicated` isn't needed.** On Harper Fabric and Harper Pro, a deploy goes to every node unless you pass `replicated=false`. Each node fetches and installs the package itself.
- **`restart=rolling`** restarts nodes one at a time. `restart=true` deploys to every node at once; each node replaces its workers a few at a time while the others keep serving.
- **`certification`**: on v5.4.0 and later, `restart=rolling` loads the release in a canary worker on each node before that node serves it, so a release that fails to load is rejected. The `certification` field in the deploy result reflects this; when it is `unavailable`, the canary step is skipped and the wait step polls `restartJobId` as before.
- **`deployment_id`**: `deploy.json` carries a `deployment_id`. **Go back to a previous release** by activating its `deployment_id`, with no rebuild or reinstall: `harper deploy project=my-app deployment_id=<id> restart=rolling`. Use `list_deployments` to see the history of what was deployed and when, and filter by commit with `sha`.
