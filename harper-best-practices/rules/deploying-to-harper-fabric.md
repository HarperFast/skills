---
name: deploying-to-harper-fabric
description: >-
  How to deploy a Harper application to Harper Fabric with the CLI, check that
  the release was certified, and roll back by activating a previous release's
  `deployment_id`.
metadata:
  mode: generate
  sources:
    - reference/v5/components/applications.md#Remote Management
    - >-
      fabric/cluster-creation-management.md#Connecting the Harper CLI to a
      Cluster
    - reference/v5/cli/commands.md#Parameters
    - reference/v5/cli/operations-api-commands.md#General Syntax
    - >-
      reference/v5/operations-api/operations.md#Certifying a release in a canary
      worker
    - >-
      reference/v5/operations-api/operations.md#Staging a build and activating
      it later
    - reference/v5/operations-api/operations.md#Going back to a previous release
    - reference/v5/operations-api/operations.md#Retrying an activation
    - reference/v5/operations-api/operations.md#`list_deployments`
    - reference/v5/operations-api/operations.md#`get_job`
  sourceCommit: d5093acc40fd0df19805919fca0add4a6487f41b
  inputHash: 6bd86c3cff10b478
---

# Deploying to Harper Fabric

Instructions for the agent to deploy a Harper application to Harper Fabric using the CLI, verify certification, and roll back using a previous release's `deployment_id`.

**Instead of:** Docker Compose stacks; deploying several services separately. Use this rule rather than adding that service. See `planning-a-harper-application`.

## When to Use

Apply this rule when deploying a Harper application to a remote Harper Fabric cluster, checking that a rolling deploy was certified on every node, or rolling back to a previous release by activating a stored `deployment_id`. Also apply it when provisioning credentials for private-source deploys.

## How It Works

1. **Authenticate against the cluster**: Run `harper login` once, pointing at the cluster's Application URL (found on **Config → Overview**). The CLI stores the token and sets the URL as the default target. If the current directory has a `.env` file, and neither that file nor your environment sets `HARPER_CLI_TARGET` or `CLI_TARGET`, login appends `HARPER_CLI_TARGET` to it.

   ```bash
   harper login <Application URL>
   # Provide cluster username and password when prompted
   ```

   For CI/CD pipelines, use workload identity (OIDC) or a refresh token from `harper login --for-ci` instead of a password. See [deploying-from-ci.md](deploying-from-ci.md) for a complete GitHub Actions workflow. For a one-off command, `auth_username=` and `auth_password=` are also available as dedicated parameters (not recommended for production); they take precedence over environment variables and saved login tokens.

2. **Deploy the application**: Run `harper deploy` with the required parameters. A bare `target` host defaults to `https://<host>:9925`. Use `restart=rolling` for a staggered, zero-downtime restart across the cluster. Pass `replicated=false` to deploy to the called node only.

   ```bash
   harper deploy \
     project=<name> \
     package=<package> \
     target=<remote> \
     restart=true \
     replicated=true
   ```

   For a rolling restart:

   ```bash
   harper deploy \
     project=<name> \
     package=<package> \
     target=<remote> \
     restart=rolling \
     replicated=true
   ```

   Key parameters:

   | Parameter             | Description                                                                        |
   | --------------------- | ---------------------------------------------------------------------------------- |
   | `package=<reference>` | npm, GitHub, or tarball reference. Omit to deploy current directory.               |
   | `target=<url>`        | Remote Harper instance URL. Bare host defaults to `https://<host>:9925`.           |
   | `wait=false`          | With `restart=rolling`, exit after the called node takes the release.              |
   | `wait_timeout=<ms>`   | With `restart=rolling`, maximum wait time per node. Default: ten minutes per node. |
   | `json=true`           | Print output as JSON instead of YAML.                                              |

3. **Choose a package source**: The `package` field accepts any valid npm dependency value.

   | Source             | Example                                                                                       |
   | ------------------ | --------------------------------------------------------------------------------------------- |
   | npm package        | `package="@harperdb/status-check"`                                                            |
   | GitHub (public)    | `package="HarperFast/status-check"` or `package="https://github.com/HarperFast/status-check"` |
   | Private repo (SSH) | `package="git+ssh://git@github.com:HarperDB/secret-app.git"`                                  |
   | Tarball            | `package="https://example.com/application.tar.gz"`                                            |

   For git tags, use the `semver` directive: `HarperFast/application-template#semver:v1.0.0`. For an SSH-based private repo, register the key with `add_ssh_key` first.

4. **Provision credentials for private repositories**: Run `harper deploy setup=true` once per component and source. (With `provider=github-actions`, it sets up GitHub Actions OIDC deploys instead.) This requires `super_user` privileges — run it with an administrative credential rather than the CI identity it provisions for.

   ```bash
   harper deploy setup=true
   ```

   The setup flow:
   - Fetches the cluster's public key with `get_secrets_public_key`.
   - Encrypts the token locally into an `enc:v1:` envelope.
   - Stores only the ciphertext with `set_secret` in the component-scoped tier.
   - Grants the component permission to resolve it with `grant_secret`.

   Use a **fine-grained** personal access token scoped to **Contents: Read-only** on the single repository. Avoid broader tokens: the GitHub CLI session token typically carries `read:org`, `gist`, `workflow`, and `repo` scopes across your whole account. The stored token is durable and replayed on every cold deploy and rollback.

5. **Deploy by reference for a reproducible source**: `by_ref=true` sends a pinned git reference instead of uploading the working directory, and the cluster fetches and builds that exact commit. It resolves the repository's `origin` remote and the current commit, then deploys `package=git+https://github.com/<owner>/<repo>.git#<full commit SHA>`.

   ```bash
   harper deploy by_ref=true restart=true replicated=true
   ```

   Deploy a specific tag or commit with `ref`:

   ```bash
   harper deploy ref=v1.2.0 restart=true replicated=true
   harper deploy ref=9f8c2a1 restart=true replicated=true
   ```

   | Parameter          | Description                                                              |
   | ------------------ | ------------------------------------------------------------------------ |
   | `ref=<committish>` | Branch, tag, or commit SHA to deploy. Resolved to SHA. Implies `by_ref`. |

   Tags and branches are resolved to a full commit SHA before the deploy is sent. A `ref` that cannot be resolved stops the deploy — run `git fetch` and retry, or pass a full commit SHA. A full commit SHA is accepted directly with no resolution. Only `refs/tags/*` and `refs/heads/*` are accepted as qualified ref namespaces; a ref like `refs/pull/123/head` is rejected up front.
   - On a GitHub Actions `pull_request` run, `by_ref` deploys the pull request's head commit. If the event payload isn't readable, the deploy stops; pass the commit explicitly:

     ```bash
     harper deploy ref=${{ github.event.pull_request.head.sha }} restart=true replicated=true
     ```

   - For a private repository, pass `credential=true`. Provision the credential first with `harper deploy setup=true`:

     ```bash
     harper deploy by_ref=true credential=true restart=true replicated=true
     ```

6. **Activate a staged build**: Make a staged build live using its `deployment_id`. Pass `restart` here, not on the stage step. Takes no `package`, `payload`, `credentials`, install options, or `urlPath`/`host` — those are rejected rather than ignored, because the staged build already decided them.

   ```json
   {
   	"operation": "deploy_component",
   	"project": "my-app",
   	"deployment_id": "a3f8c2d1-..."
   }
   ```

   - `404` means the id never existed on that node, was pruned, or the release was replaced and not kept. A `409` means the build exists but cannot be activated (e.g., belongs to another component, or files changed after staging).

7. **Stage a build for later activation**: Pass `activate=false` (`activate: false` in the operation) to build and install without making the release live. `activate: false` cannot be combined with `restart`.

   ```json
   {
   	"operation": "deploy_component",
   	"project": "my-app",
   	"package": "npm:@my-org/my-app@1.2.3",
   	"activate": false
   }
   ```

   The response names the artifact waiting to be activated:

   ```json
   {
   	"deployment_id": "a3f8c2d1-...",
   	"message": "Staged: my-app. Deploy it with deploy_component deployment_id=a3f8c2d1-..."
   }
   ```

   The response includes a `deployment_id` naming the staged artifact. Staged builds and replaced releases together count against `deployment.stagingRetention.maxCount` (default `5`). Each kept release is a full installed copy of the component, `node_modules` included. The oldest are removed at the start of that component's next deploy and at startup.
   - `file:` directory sources cannot be staged with `activate=false` and are not kept as rollback targets.

8. **Roll back to a previous release**: When a deploy replaces the live release, Harper keeps the replaced one under its `deployment_id`. Use `list_deployments` to find the id, then activate it with no rebuild or reinstall.

   ```bash
   harper deploy project=<name> deployment_id=<id> restart=true
   ```

   Or via the operations API:

   ```json
   {
   	"operation": "deploy_component",
   	"project": "my-app",
   	"deployment_id": "<id of the deployment you want back>",
   	"restart": true
   }
   ```

9. **Check certification after a rolling deploy**: A deploy with `"restart": "rolling"` certifies the release on each node using a canary worker before rolling it out. The deploy response includes a `certification` field:

   | `certification` | Meaning                                                                                                                                                                         |
   | --------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
   | `certified`     | Canary loaded the release; rollout proceeded.                                                                                                                                   |
   | `uncertified`   | The rollout went on unchecked: the component ran nothing as it loaded (`loadComponent: dev-only`, an absent `if-installed` component, or safe mode), or no worker was replaced. |
   | `unavailable`   | Deploy restarted unchecked (no worker loads the component, `isolated` setting changed, already live, or `package: file:<dir>` source).                                          |
   | `not-requested` | The deploy did not restart.                                                                                                                                                     |
   - **A rejected release fails the deploy.** If the canary throws while loading the component, exits, or doesn't report within a minute, the deploy fails with `400`. The release it replaced is made live again, and nothing is replicated to other nodes. The error carries `certification` as an object with `status` set to `rejected`, or `status: "interrupted"` for a restart that stopped before the canary decided.
   - **A release with nothing to go back to fails closed.** A rejected first deploy, or one whose previous release was not kept, stays on disk, but no worker on that node loads it, even after Harper restarts. `get_status` reports the component as failed and says why. Deploy a fix, or activate the same `deployment_id` again with `restart` once the cause is fixed.
   - Another deploy or `drop_component` of the component on that node is refused with `409` until the rollout has finished.

10. **Check rolling deploy job status**: A `deploy_component` with `"restart": "rolling"` returns a `restartJobId`. Call `get_job` on the node that received the deploy — `system.hdb_job` is not replicated.

    ```json
    { "operation": "get_job", "id": "<restartJobId>" }
    ```

    `get_job` returns status `COMPLETE`, `IN_PROGRESS`, or `ERROR`. It answers only on the node that ran the job. For a rolling deploy, that is the node that received the deploy. A deploy-only role that polls rolling deploys must list `get_job` in its `operations` allowlist.

11. **Monitor `list_deployments` correctly**: A deploy in progress reads `pending`, or `loading` once its release has started loading. A rolling deploy's record reads `rolling_out` until the job has visited every node; filter `list_deployments` without `status` and check each record's `status` is a finished value (`success`, `failed`, `staged`, or `partial`). `completed_at` alone does not indicate a finished deploy, since a `rolling_out` record already has it.

    ```json
    {
    	"operation": "list_deployments",
    	"project": "my-app",
    	"limit": 20
    }
    ```

    - The `list_deployments` response strips `payload_blob` and replaces it with `payload_blob_present`; use `get_deployment_payload` to retrieve the tarball.

## Examples

### Full rolling deploy with certification check

```bash
# Authenticate once
harper login https://my-cluster.harperdbcloud.com

# Deploy with rolling restart
harper deploy \
  project=my-app \
  package="HarperFast/my-app#semver:v1.0.0" \
  restart=rolling \
  replicated=true
```

After the deploy responds, poll the job on the receiving node using the `restartJobId` from the deployment record:

```json
{ "operation": "get_job", "id": "<restartJobId>" }
```

Wait for `COMPLETE`. If the result is `ERROR`, the message lists each node's outcome under `activated`.

### Stage, inspect, then activate

```json
{
	"operation": "deploy_component",
	"project": "my-app",
	"package": "npm:@my-org/my-app@1.2.3",
	"activate": false
}
```

Response:

```json
{
	"deployment_id": "a3f8c2d1-...",
	"message": "Staged: my-app. Deploy it with deploy_component deployment_id=a3f8c2d1-..."
}
```

Activate in a maintenance window:

```json
{
	"operation": "deploy_component",
	"project": "my-app",
	"deployment_id": "a3f8c2d1-...",
	"restart": true
}
```

### Roll back to a previous release

```bash
# Find the deployment_id to restore
# { "operation": "list_deployments", "project": "my-app" }

harper deploy project=my-app deployment_id=<id> restart=true
```

### Deploy by git tag (by reference)

```bash
harper deploy ref=refs/tags/v2.0.0 restart=true replicated=true
```

Tags and branches are resolved to a full commit SHA before the deploy is sent. Commit and push first — the cluster clones from the remote and only sees pushed commits.

## Notes

- `replicated=false` deploys to the node you called only. On Harper Pro and Fabric, omitting it deploys to every node.
- `restart=rolling` cannot be combined with `activate=false`.
- `deployment.stagingRetention.maxCount` (default `5`) caps how many staged builds and kept replaced releases a component holds together. Builds pruned before activation must be staged again.
- A node that never had a release, or no longer keeps it, answers `404` on activation. `deploy_component` reports that as a failed peer.
- `get_job` answers only on the node that ran the job. For a rolling deploy, that is the node that received the `harper deploy` call.
- `enc:v1:` envelopes produced by `harper deploy setup=true` are stored scoped to the component, never in the global `processEnv` tier. The plaintext never leaves your machine.
- `refs/tags/*` and `refs/heads/*` are the only qualified ref namespaces the cluster accepts. A ref like `refs/pull/123/head` is rejected up front even if your local checkout can resolve it.
- See [creating-a-fabric-account-and-cluster.md](creating-a-fabric-account-and-cluster.md) for setting up the cluster before deploying.
- See [deploying-from-ci.md](deploying-from-ci.md) for deploying from GitHub Actions with no stored credential.
