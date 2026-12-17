CREATE TABLE "music_ratings" (
	"media_id" text,
	"user_id" text,
	"job_id" text DEFAULT '',
	"value" integer NOT NULL,
	"updated_at" text NOT NULL,
	CONSTRAINT "music_ratings_pkey" PRIMARY KEY("media_id","user_id","job_id")
);
--> statement-breakpoint
CREATE INDEX "music_ratings_user_idx" ON "music_ratings" ("user_id");