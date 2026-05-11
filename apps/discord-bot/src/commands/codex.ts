import { SlashCommandBuilder } from "discord.js";

export const codexCommand = new SlashCommandBuilder()
  .setName("codex")
  .setDescription("CodexAppServer に開発補助タスクを依頼します。")
  .addSubcommand((subcommand) =>
    subcommand
      .setName("ask")
      .setDescription("workspace について変更なしで質問します。")
      .addStringOption((option) =>
        option
          .setName("prompt")
          .setDescription("Codex に質問する内容")
          .setRequired(true)
          .setMaxLength(1800)
      )
      .addStringOption((option) =>
        option
          .setName("project")
          .setDescription("対象 workspace project。未指定時は workspace root")
          .setRequired(false)
          .setMinLength(1)
          .setMaxLength(64)
      )
  )
  .addSubcommand((subcommand) =>
    subcommand
      .setName("plan")
      .setDescription("実装前に方針、影響範囲、検証手順を作成します。")
      .addStringOption((option) =>
        option
          .setName("prompt")
          .setDescription("計画してほしい内容")
          .setRequired(true)
          .setMaxLength(1800)
      )
      .addStringOption((option) =>
        option
          .setName("project")
          .setDescription("対象 workspace project。未指定時は workspace root")
          .setRequired(false)
          .setMinLength(1)
          .setMaxLength(64)
      )
  )
  .addSubcommand((subcommand) =>
    subcommand
      .setName("propose")
      .setDescription("変更差分の提案を作成します。")
      .addStringOption((option) =>
        option
          .setName("prompt")
          .setDescription("Codex に依頼する内容")
          .setRequired(true)
          .setMaxLength(1800)
      )
      .addStringOption((option) =>
        option
          .setName("project")
          .setDescription("対象 workspace project。未指定時は workspace root")
          .setRequired(false)
          .setMinLength(1)
          .setMaxLength(64)
      )
  )
  .addSubcommand((subcommand) =>
    subcommand
      .setName("status")
      .setDescription("task の状態と proposal 一覧を確認します。")
      .addStringOption((option) =>
        option
          .setName("task_id")
          .setDescription("確認する Task ID")
          .setRequired(true)
      )
  )
  .addSubcommand((subcommand) =>
    subcommand
      .setName("proposal")
      .setDescription("proposal の詳細と保存済み patch を確認します。")
      .addStringOption((option) =>
        option
          .setName("proposal_id")
          .setDescription("確認する Proposal ID")
          .setRequired(true)
      )
      .addIntegerOption((option) =>
        option
          .setName("patch_part")
          .setDescription("表示する patch 分割番号。既定値は 1")
          .setRequired(false)
          .setMinValue(1)
      )
  )
  .addSubcommand((subcommand) =>
    subcommand
      .setName("logs")
      .setDescription("task の Gateway log を確認します。")
      .addStringOption((option) =>
        option
          .setName("task_id")
          .setDescription("確認する Task ID")
          .setRequired(true)
      )
      .addIntegerOption((option) =>
        option
          .setName("part")
          .setDescription("表示する log 分割番号。既定値は 1")
          .setRequired(false)
          .setMinValue(1)
      )
  )
  .addSubcommand((subcommand) =>
    subcommand
      .setName("diff")
      .setDescription("task 対象 workspace の git diff を確認します。")
      .addStringOption((option) =>
        option
          .setName("task_id")
          .setDescription("確認する Task ID")
          .setRequired(true)
      )
      .addIntegerOption((option) =>
        option
          .setName("part")
          .setDescription("表示する diff 分割番号。既定値は 1")
          .setRequired(false)
          .setMinValue(1)
      )
  )
  .addSubcommand((subcommand) =>
    subcommand
      .setName("workspace")
      .setDescription("現在の workspace のフォルダ状況を確認します。")
      .addIntegerOption((option) =>
        option
          .setName("depth")
          .setDescription("表示するフォルダ階層。既定値は 2、最大 4")
          .setRequired(false)
          .setMinValue(0)
          .setMaxValue(4)
      )
  )
  .addSubcommand((subcommand) =>
    subcommand
      .setName("workspace-create")
      .setDescription("固定 workspace 直下に作業用フォルダを作成します。")
      .addStringOption((option) =>
        option
          .setName("name")
          .setDescription("作成するフォルダ名。英数字、ハイフン、アンダースコアのみ")
          .setRequired(true)
          .setMinLength(1)
          .setMaxLength(64)
      )
  )
  .addSubcommand((subcommand) =>
    subcommand
      .setName("export-plan")
      .setDescription("workspace project の取り込み計画を表示します。実行はしません。")
      .addStringOption((option) =>
        option
          .setName("project")
          .setDescription("対象 workspace project")
          .setRequired(true)
          .setMinLength(1)
          .setMaxLength(64)
      )
      .addStringOption((option) =>
        option
          .setName("target")
          .setDescription("取り込み先を表す固定 label。path ではありません")
          .setRequired(true)
          .setMinLength(1)
          .setMaxLength(64)
      )
  );

export const commandDefinitions = [codexCommand.toJSON()];
