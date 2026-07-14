---
name: Artifact routing conflict fix
description: How to correctly call verifyAndReplaceArtifactToml and avoid "use impure" capture errors
---

## Rule
`verifyAndReplaceArtifactToml` is a registered CodeExecution callback — call it directly at the top level of the CodeExecution block. Do NOT wrap it inside a `"use impure"` function; that causes a capture error.

## Correct pattern
1. Write the temp TOML with the `WriteFile` tool (not inside CodeExecution).
2. In CodeExecution, call `verifyAndReplaceArtifactToml({ tempFilePath, artifactTomlPath })` directly.

**Why:** The durable runtime replays callbacks; "use impure" closures cannot capture outer bindings, so the call fails at serialization time.

## Conflict symptom
Two artifacts both at `previewPath = "/"` causes the proxy to 502 or serve the wrong one. Fix by moving one to `"/slug/"`.
