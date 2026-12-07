# Waline Issue Q&A

This GitHub Actions workflow uses [GitHub Agentic Workflows](https://github.com/github/gh-aw) and your own OpenAI API key. It does not require another server or a GitHub App.

## Preview first

1. In the Waline repository, add a dedicated OpenAI API project key as the `OPENAI_API_KEY` Actions secret. Only set one of `OPENAI_API_KEY` and `CODEX_API_KEY`; the latter takes precedence. Never share the key in an issue or commit. Review the API project's usage and rate limits.
2. On the default branch, go to **Actions → Waline Issue Q&A → Run workflow** and enter the number of a public issue. Preview is always staged, even after live mode is enabled. Inspect the run summary and outputs; it does not post an issue comment. Try examples with a documented answer, insufficient information, and a bug or security report that should produce no answer. Do not use private advisory material or issues containing real secrets.
3. To opt in to automatic replies, create the repository label `ai-qa`, then set the Actions repository variable `WALINE_ISSUE_QA` to `live`. Only newly opened issues with that label qualify. The **Usage question / 使用咨询（AI）** form applies it automatically once the label exists. Normal bug reports, feature requests and Discussions keep their existing routes. Remove the variable or disable the workflow to stop new automatic runs; cancel in-flight runs if they must not publish.

When enabling, use a test issue from a normal contributor account to verify that the form adds the label and that only one reply is posted. If no supported answer is found, the agent should log a no-op instead. Maintainers should not use the bot as a substitute for private security triage or final issue decisions.

The agent reads only the Waline repository; GitHub writes are handled by the separate comment publisher. The publisher targets the selected issue, not a model-selected issue; preview never publishes. Bash and file editing are disabled for the agent, and replies pass a separate threat detection job. External issue runs are limited per account, with further per-run and daily AI credit limits. These safeguards reduce risk but do not guarantee correct answers.

## Editing

Edit `.github/workflows/waline-issue-qa.md`, then run `gh aw compile waline-issue-qa --strict` using gh-aw v1.2.2. Commit both the source and the generated `.lock.yml`. Do not edit the generated YAML by hand.
