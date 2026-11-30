-- Discord servers a workspace installed the Superstar bot in (through Discord's own authorization screen).
CREATE TABLE "discord_guild_grants" (
    "workspace_id" UUID NOT NULL,
    "guild_id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "discord_guild_grants_pkey" PRIMARY KEY ("workspace_id", "guild_id")
);

ALTER TABLE "discord_guild_grants" ADD CONSTRAINT "discord_guild_grants_workspace_id_fkey"
    FOREIGN KEY ("workspace_id") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;