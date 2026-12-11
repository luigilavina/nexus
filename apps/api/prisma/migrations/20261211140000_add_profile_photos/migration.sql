CREATE TABLE "profile_photos" (
    "user_id" UUID NOT NULL,
    "image_data" BYTEA NOT NULL,
    "media_type" VARCHAR(30) NOT NULL,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "profile_photos_pkey" PRIMARY KEY ("user_id"),
    CONSTRAINT "profile_photos_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
