-- Customers outside India buy credits in US dollars: amount_paise then holds cents. Existing purchases were in rupees.
ALTER TABLE "credit_purchases" ADD COLUMN "currency" TEXT NOT NULL DEFAULT 'INR';
