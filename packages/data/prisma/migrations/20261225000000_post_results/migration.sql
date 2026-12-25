-- Latest likes, comments and other numbers of each published Facebook or Instagram post.
CREATE TABLE "post_results" (
    "destination_id" UUID NOT NULL,
    "likes" INTEGER,
    "comments" INTEGER,
    "shares" INTEGER,
    "saves" INTEGER,
    "views" INTEGER,
    "reach" INTEGER,
    "checked_at" TIMESTAMP(3) NOT NULL,
    "collected_at" TIMESTAMP(3),
    "error" TEXT,

    CONSTRAINT "post_results_pkey" PRIMARY KEY ("destination_id")
);

ALTER TABLE "post_results" ADD CONSTRAINT "post_results_destination_id_fkey" FOREIGN KEY ("destination_id") REFERENCES "destinations"("id") ON DELETE CASCADE ON UPDATE CASCADE;
