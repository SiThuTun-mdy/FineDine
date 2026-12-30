import { LoadingRegion } from '@/components/states/Skeletons'
import { Skeleton } from '@/components/ui/skeleton'

export default function MenuSkeleton() {
    return (
        <LoadingRegion className="min-h-dvh bg-gray-50">
            <div className="flex items-center gap-3 bg-brand-blue px-4 py-4">
                <Skeleton className="h-10 w-10 rounded-full bg-white/20" />
                <Skeleton className="h-6 w-40 bg-white/20" />
            </div>
            <div className="flex gap-2 px-4 py-2">
                {[0, 1, 2].map((i) => (
                    <Skeleton key={i} className="h-7 w-20 rounded-full" />
                ))}
            </div>
            <div className="space-y-3 px-4 py-6">
                {[0, 1, 2, 3].map((i) => (
                    <div key={i} className="flex gap-3 rounded-lg border bg-white p-3">
                        <Skeleton className="h-16 w-16 shrink-0" />
                        <div className="flex-1 space-y-2">
                            <Skeleton className="h-4 w-3/4" />
                            <Skeleton className="h-3 w-full" />
                            <Skeleton className="h-4 w-1/4" />
                        </div>
                    </div>
                ))}
            </div>
        </LoadingRegion>
    )
}
