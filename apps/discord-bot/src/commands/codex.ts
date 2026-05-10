import { SlashCommandBuilder } from "discord.js";

export const codexCommand = new SlashCommandBuilder()
  .setName("codex")
  .setDescription("CodexAppServer に開発補助タスクを依頼します。")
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
      .setName("logs")
      .setDescription("task の Gateway log を確認します。")
      .addStringOption((option) =>
        option
          .setName("task_id")
          .setDescription("確認する Task ID")
          .setRequired(true)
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
  );

export const commandDefinitions = [codexCommand.toJSON()];
