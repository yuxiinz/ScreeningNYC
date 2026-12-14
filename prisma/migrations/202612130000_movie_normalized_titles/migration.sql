-- AlterTable
ALTER TABLE "Movie" ADD COLUMN "normalizedTitle" TEXT NOT NULL DEFAULT '',
ADD COLUMN "normalizedOriginalTitle" TEXT;

-- CreateIndex
CREATE INDEX "Movie_normalizedTitle_idx" ON "Movie"("normalizedTitle");

-- CreateIndex
CREATE INDEX "Movie_normalizedOriginalTitle_idx" ON "Movie"("normalizedOriginalTitle");
