'use client'

import { useId, useState } from 'react'
import ShowtimeRow, { type ShowtimeRowItem } from './ShowtimeRow'

type DateShowtimesProps = {
  movieTitle: string
  runtimeMinutes: number | null
  showtimes: ShowtimeRowItem[]
}

export default function DateShowtimes({
  movieTitle,
  runtimeMinutes,
  showtimes,
}: DateShowtimesProps) {
  const [expanded, setExpanded] = useState(false)
  const listId = useId()
  const [next, ...remaining] = showtimes

  function renderRow(showtime: ShowtimeRowItem) {
    return (
      <ShowtimeRow
        key={showtime.id}
        movieTitle={movieTitle}
        showtime={showtime}
        fallbackRuntimeMinutes={runtimeMinutes}
        theaterClassName="text-[0.9rem] tracking-[0.5px] text-text-muted"
        ticketLinkClassName="whitespace-nowrap border-b border-text-primary pb-0.5 text-[0.8rem] text-text-primary opacity-75 no-underline"
      />
    )
  }

  return (
    <div className="flex flex-col gap-3">
      {renderRow(next)}
      {remaining.length > 0 && (
        <>
          <button
            type="button"
            aria-expanded={expanded}
            aria-controls={listId}
            onClick={() => setExpanded(open => !open)}
            className="inline-flex min-h-10 cursor-pointer items-center gap-2 self-start rounded-panel border border-border-strong px-4 text-xs font-bold tracking-[0.06em] text-text-body transition-colors hover:border-border-input hover:bg-panel-bg hover:text-text-primary focus-visible:outline-2 focus-visible:outline-offset-2"
          >
            {expanded
              ? 'SHOW LESS'
              : `SHOW ${remaining.length} MORE SHOWTIME${remaining.length === 1 ? '' : 'S'}`}
            <svg
              aria-hidden="true"
              width="14"
              height="14"
              viewBox="0 0 16 16"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.75"
              className={expanded ? 'rotate-180' : ''}
            >
              <path d="m3 6 5 5 5-5" />
            </svg>
          </button>
          <div id={listId} hidden={!expanded} className="space-y-3">
            {expanded && remaining.map(renderRow)}
          </div>
        </>
      )}
    </div>
  )
}
