-- Reminders can also reach a member on WhatsApp: their number, and when they agreed to be messaged there.
ALTER TABLE "users" ADD COLUMN "whatsapp_number" TEXT;
ALTER TABLE "users" ADD COLUMN "whatsapp_opt_in_at" TIMESTAMP(3);
