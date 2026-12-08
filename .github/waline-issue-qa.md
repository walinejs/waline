# Waline Issue and Discussion Triage

This GitHub Actions workflow uses [GitHub Agentic Workflows](https://github.com/github/gh-aw) and your own OpenAI API key. It does not require another server or a GitHub App.

Waline keeps its existing Issue and Discussion forms, including the Q&A template. When enabled, the workflow considers newly opened Issues and newly created Discussions from human accounts, regardless of template or Discussion category. It answers usage questions from docs, checks the source for likely causes of ordinary bugs, and provides non-binding feasibility and cost estimates for feature suggestions. It skips security reports, sensitive information, and posts where it cannot add a useful, supported answer.

## Follow-up questions

After the bot has replied, the original author can ask a follow-up in a new comment. Other participants can start a comment with `/waline-ai` followed by a question. The bot reads the conversation for context and answers only the triggering comment. It skips acknowledgments, questions already answered, comments on pull requests, and comments written by bots. If it cannot verify its earlier reply, it does not answer. Editing a comment does not trigger a new response.

## Preview first

1. Add a dedicated OpenAI API project key as the `OPENAI_API_KEY` repository Actions secret. Set only one of `OPENAI_API_KEY` and `CODEX_API_KEY`; the latter takes precedence. Never share the key in a GitHub thread or commit.
2. On the default branch, go to **Actions → Waline Issue and Discussion Triage → Run workflow**. Choose `issue` or `discussion`, then enter the public thread number. Hand-run previews and GitHub re-runs of automatic jobs never publish comments, even when live mode is on. Review the Actions summary; try a documented question, an ordinary bug, a feature proposal, and an already answered thread. Do not use private advisory material or issues containing real secrets.
3. To opt in to new automatic replies, set the Actions repository variable `WALINE_ISSUE_QA` to `live`. No labels or forms need to be added. Verify a new Issue and a new Discussion from a normal contributor account, including a Discussion created via the organization’s Discussions page. Verify that a follow-up from the thread author and a follow-up starting with `/waline-ai` from another user both stay in the original thread; re-running either job must not add a comment. Remove the variable or disable the workflow to stop new automatic runs, and cancel any in-flight runs that must not publish.

The agent reads only the Waline repository, including posts from first-time reporters, and treats them as untrusted input. It does not run shell commands or edit files. A separate publisher may add one comment in the triggering thread per initial run after threat detection. It cannot merge, close, or label anything. Limits apply per account, per run, and per day. Verify advice and estimates before acting on them.

## Editing

Edit `.github/workflows/waline-issue-qa.md`, then run `gh aw compile waline-issue-qa --strict` using gh-aw v1.2.2. Commit both the source and the generated `.lock.yml`. Do not edit the generated YAML by hand.
