import { useTranslation } from 'react-i18next'
import { FormDialog } from '@/components/feedback/FormDialog'
import { useGetTripPolicyQuery } from '@/app/api/partnerPolicyApi'

/** The booking & cancellation policy for an operator's trip, before paying (7 Dec 2026). */
export function TripPolicyDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const { t, i18n } = useTranslation(['checkout'])
  const lang = i18n.language?.startsWith('ar') ? 'ar' : 'en'
  const { data, isLoading, isError } = useGetTripPolicyQuery(lang, { skip: !open })

  return (
    <FormDialog open={open} onOpenChange={onOpenChange} title={data?.title ?? t('checkout:checkout.supplierPolicyLink')} size="lg">
      {isLoading && <p className="text-[14px] text-ink-muted">{t('checkout:checkout.supplierPolicyLoading')}</p>}
      {isError && <p className="text-[14px] text-state-danger">{t('checkout:checkout.supplierPolicyError')}</p>}
      {data && (
        <div dir={data.lang === 'ar' ? 'rtl' : 'ltr'} className="space-y-md text-[14px] text-ink-primary">
          {data.intro && <p>{data.intro}</p>}
          {data.sections.map((section) => (
            <section key={section.title}>
              <h3 className="mb-xs text-[15px] font-semibold">{section.title}</h3>
              {section.text && <p className="mb-xs">{section.text}</p>}
              {section.table && (
                <table className="mb-xs w-full border-collapse overflow-hidden rounded-lg text-[13px]">
                  <tbody>
                    {[section.table.head, ...section.table.rows].map((cells, i) => (
                      <tr key={i} className={i === 0 ? 'bg-brand-primary/8 font-semibold' : 'border-t border-border-default'}>
                        {cells.map((cell, j) => (
                          <td key={j} className="px-sm py-xs">{cell}</td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
              {section.items && (
                <ul className="list-disc space-y-[2px] ps-lg">
                  {section.items.map((item) => (
                    <li key={item}>{item}</li>
                  ))}
                </ul>
              )}
            </section>
          ))}
        </div>
      )}
    </FormDialog>
  )
}
