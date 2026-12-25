import { isJsonObject } from '@/lib/api/input'
import { CsvError } from 'csv-parse/sync'
import { NextResponse } from 'next/server'

import {
  buildInvalidJsonResponse,
  buildUnauthorizedResponse,
  jsonError,
} from '@/lib/api/route'
import { getCurrentUserId } from '@/lib/auth/require-user-id'
import { importMoviesForUser } from '@/lib/user-movies/import'

const MAX_CSV_CONTENT_LENGTH = 2_000_000

export async function POST(request: Request) {
  const userId = await getCurrentUserId()

  if (!userId) {
    return buildUnauthorizedResponse()
  }

  let body: unknown

  try {
    body = await request.json()
  } catch {
    return buildInvalidJsonResponse()
  }

  if (!isJsonObject(body)) {
    return jsonError('INVALID_BODY', 'Request body must be a JSON object.', 400)
  }

  const listType = body.listType
  const csvContent = typeof body.csvContent === 'string' ? body.csvContent : ''

  if (listType !== 'want' && listType !== 'watched') {
    return jsonError(
      'INVALID_LIST_TYPE',
      'listType must be either "want" or "watched".',
      400
    )
  }

  if (!csvContent.trim()) {
    return jsonError('EMPTY_CSV', 'csvContent must not be empty.', 400)
  }

  if (csvContent.length > MAX_CSV_CONTENT_LENGTH) {
    return jsonError('CSV_TOO_LARGE', 'CSV file is too large to import right now.', 413)
  }

  try {
    const summary = await importMoviesForUser(userId, {
      listType,
      csvContent,
    })

    return NextResponse.json({
      ok: true,
      ...summary,
    })
  } catch (error) {
    if (
      error instanceof CsvError ||
      (error instanceof Error && error.message.startsWith('Unsupported CSV columns'))
    ) {
      return jsonError('INVALID_CSV', error.message, 400)
    }

    console.error('[api][me][movies][import][POST]', error)
    return jsonError('INTERNAL_ERROR', 'Could not import movies right now.', 500)
  }
}
