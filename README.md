# Hermes Language Packs

Translations for [Hermes Agent](https://github.com/NousResearch/hermes-agent). The plugin is at the repository root. Hermes reads the catalogs as data; the translation tools run separately in CI. No model key is needed to use a language.

## Using a pack

While this repository is internal, installation requires repository access. On builds with the on-demand catalog integration, select a language in Settings or use `hermes config set display.language de`. Listing options does not install anything. Missing messages fall back to English.

For a manual install on a compatible build, use `hermes plugins install NousResearch/hermes-language-packs` and enable the plugin. Desktop and dashboard support require the corresponding Hermes clients. This repository does not publish an update to those clients by itself.

## Contributing translations

The 16 language IDs are `af`, `ar`, `de`, `es`, `fr`, `ga`, `hu`, `it`, `ja`, `ko`, `pt`, `ru`, `tr`, `uk`, `zh`, and `zh-hant`. Desktop coverage is partial, especially for `af`, `ga`, `hu`, `it`, `ko`, `pt`, `tr`, and `uk`.

| Surface | Catalog |
| --- | --- |
| Agent, CLI and gateway | `locales/<id>.yaml` |
| Terminal UI | `locales/<id>.tui.yaml` |
| Desktop | `locales/<id>.desktop.yaml` |
| Dashboard | `web/<id>.json` |

Edit the relevant file, keep placeholders and commands intact, and [mark the correction](tools/language-packs/README.md#fixing-a-translation-by-hand) before opening a PR. Include the state file in your change. Corrections are protected until the English changes.

The initial CLI and TUI catalogs and sync tooling came from [official-plugins #970](https://github.com/NousResearch/hermes-official-plugins/pull/970). Desktop and dashboard catalogs were exported from Hermes Agent. See [translation tooling](tools/language-packs/README.md) for validation, model configuration and the opt-in sync workflow.
