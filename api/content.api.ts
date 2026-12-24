import { IGeneric, IPagination } from "@/types/api/auth.types";
import { apiCall, getAuthToken } from "./profile.api";
import { IAddReactionResponse, IAdsResponse, IBannerContentResponse, ICastsResponse, IContentUserStatusResponse, IContinueWatchingResponse, IEnumsResponse, IHomeAdsResponse, IPremiumContentCostResponse, IRatingData, IReactionData, IRegisteredContinueWatching, ISearchMainResponse, ISearchResponse, ISeasonDataResponse, IVODbyEnumIDResponse, IVodDetailsResponse, IVodMetaResponse, IVODRatingResponse, IVodSubtitleResponse } from "@/types/api/content.types";
import {ApiResponse, create} from 'apisauce';
import {BASE_URL} from '@env';
import {useGuestAccessStore} from '@/store/guestAccess.store';
import {getGuestInterestPreferences} from '@/Utils/interestPreferences';
import {
    filterCategoryVodContent,
    filterGeneralVodContent,
    filterMusicVideoContent,
} from '@/Utils/contentVisibility';

interface IVideoSourceResponse extends IGeneric {
    data: {source: string};
}

const publishingCatalogApi = create({
    baseURL: BASE_URL,
    headers: {'Content-Type': 'application/json'},
    timeout: 12000,
});

async function publishingCatalogGet<T>(path: string) {
    const token = await getAuthToken();
    return publishingCatalogApi.get<T>(
        path,
        undefined,
        token ? {headers: {'customer-auth': token}} : undefined,
    );
}

function dedupeById<T extends {_id: string}>(items: T[]): T[] {
    return Array.from(new Map(items.map(item => [item._id, item])).values());
}

function mergeArrayResponses<
    T extends {_id: string},
    R extends IGeneric & {data: T[]},
>(primary: ApiResponse<R>, publishing: ApiResponse<R>): ApiResponse<R> {
    if (!primary.ok || !primary.data) {
        return publishing.ok && publishing.data ? publishing : primary;
    }
    if (publishing.ok && publishing.data) {
        primary.data.data = dedupeById([
            ...primary.data.data,
            ...publishing.data.data,
        ]);
    }
    return primary;
}

async function getMergedVodList(path: string) {
    const [primary, publishing] = await Promise.all([
        apiCall<IVODbyEnumIDResponse>(api =>
            api.get<IVODbyEnumIDResponse>(path),
        ),
        publishingCatalogGet<IVODbyEnumIDResponse>(path),
    ]);
    return mergeArrayResponses(primary, publishing);
}

function filterVodResponse(
    response: ApiResponse<IVODbyEnumIDResponse>,
    musicVideoCategory: boolean,
) {
    if (response.ok && response.data) {
        response.data.data = filterCategoryVodContent(
            response.data.data ?? [],
            musicVideoCategory,
        );
    }
    return response;
}

export const bannerApi = async () => {
    const path = '/customers/banner/contents';
    const [primary, publishing] = await Promise.all([
        apiCall<IBannerContentResponse>(api =>
            api.get<IBannerContentResponse>(path),
        ),
        publishingCatalogGet<IBannerContentResponse>(path),
    ]);

    if (!primary.ok || !primary.data) {
        return publishing.ok && publishing.data ? publishing : primary;
    }
    if (publishing.ok && publishing.data) {
        primary.data.data.vods = dedupeById([
            ...primary.data.data.vods,
            ...publishing.data.data.vods,
        ]);
        primary.data.data.lives = dedupeById([
            ...primary.data.data.lives,
            ...publishing.data.data.lives,
        ]);
    }
    return primary;
};

export const randomAds = async () =>
    await apiCall<IAdsResponse>(baseApi => baseApi.get<IAdsResponse>('/customers/ads/random?type=mobile'))

export const fetchHomeAds = async () =>
    await apiCall<IHomeAdsResponse>(baseApi => baseApi.get<IHomeAdsResponse>('/customers/ads/home'))

export const fetchEnums = async (enumType:string) => {
    const path = `/customers/enums/shared/get-${enumType}?page=1&limit=1000`;
    const [primary, publishing] = await Promise.all([
        apiCall<IEnumsResponse>(api => api.get<IEnumsResponse>(path)),
        publishingCatalogGet<IEnumsResponse>(path),
    ]);
    return mergeArrayResponses(primary, publishing);
}

export const getContinueWatching = async (data?: IPagination) =>
    await apiCall<IContinueWatchingResponse>(baseApi => baseApi.get<IContinueWatchingResponse>(`/customers/watched/continue-watching${data ? `?page=${data.page}&limit=${data.limit}`:''}`))

export const registerContinueWatching = async (data?: IRegisteredContinueWatching) =>
    await apiCall<IGeneric>(baseApi => baseApi.post<IGeneric>(`/customers/watched/register`, data))

export const deleteContinueWatchingById = async (_id:string) =>
    await apiCall<IGeneric>(baseApi => baseApi.delete<IGeneric>(`/customers/watched/${_id}`))

export const getVODbyEnumID = async ({pagination, enumId, musicVideoCategory = false}:{pagination?: IPagination, enumId:string, musicVideoCategory?:boolean}) =>
    filterVodResponse(
        await getMergedVodList(`/customers/shared/vods/category/${enumId}${pagination ? `?page=${pagination.page}&limit=${pagination.limit}`:''}`),
        musicVideoCategory,
    )

export const getTopTenVODs = async () =>
    filterVodResponse(
        await apiCall<IVODbyEnumIDResponse>(baseApi =>
            baseApi.get<IVODbyEnumIDResponse>('/customers/shared/vods/top-10'),
        ),
        false,
    )

export const getVODbyGenreID = async ({pagination, enumId, vodId}:{pagination: IPagination, enumId:string, vodId?:string}) =>
    filterVodResponse(
        await getMergedVodList(`/customers/shared/vods/similar-by-genre/${enumId}?page=${pagination.page}&limit=${pagination.limit}${vodId ?`&vodId=${vodId}`:''}`),
        false,
    )

export const getVODbyCastID = async ({pagination, enumId, vodId}:{pagination: IPagination, enumId:string, vodId?:string}) =>
    await getMergedVodList(`/customers/shared/vods/similar-by-cast/${enumId}?page=${pagination.page}&limit=${pagination.limit}${vodId ?`&vodId=${vodId}`:''}`)

export const getRelatedVODs = async ({pagination, vodId}:{pagination: IPagination, vodId:string}) =>
    await getMergedVodList(`/customers/shared/vods/related/${vodId}?page=${pagination.page}&limit=${pagination.limit}`)

export const recentSearches = async () =>
    await apiCall<ISearchResponse>(baseApi => baseApi.get<ISearchResponse>(`/customers/recent-search/fetch`))

export const fetchContentSuggestions = async () =>
    await apiCall<ISearchResponse>(baseApi => baseApi.get<ISearchResponse>(`/customers/shared/vods/suggestions`))

export const registerRecentSearch = async (data:{contentId:string, contentType:string}) =>
    await apiCall<IGeneric>(baseApi => baseApi.post<IGeneric>(`/customers/recent-search/register`, data))

export const searchContent = async (text:string) => {
    const path = `/customers/shared/featured/contents/search/${encodeURIComponent(text)}`;
    const [primary, publishing] = await Promise.all([
        apiCall<ISearchMainResponse>(api => api.get<ISearchMainResponse>(path)),
        publishingCatalogGet<ISearchMainResponse>(path),
    ]);

    if (!primary.ok || !primary.data) {
        return publishing.ok && publishing.data ? publishing : primary;
    }
    if (publishing.ok && publishing.data) {
        primary.data.data.vods = dedupeById([
            ...primary.data.data.vods,
            ...publishing.data.data.vods,
        ]);
        primary.data.data.events = dedupeById([
            ...primary.data.data.events,
            ...publishing.data.data.events,
        ]);
    }
    return primary;
}

export const libraryContent = async (data:{catId:string, genreId:string, pagination:IPagination}) =>
    await getMergedVodList(`/customers/shared/vods/categ-and-genre/${data.genreId}/${data.catId}?page=${data.pagination.page}&limit=${data.pagination.limit}`)

export const getVODRatings = async (vodId:string) =>
    await apiCall<IVODRatingResponse>(baseApi => baseApi.get<IVODRatingResponse>(`/customers/ratings/fetch/${vodId}`))

export const addVODRating = async (data:IRatingData) =>
    await apiCall<IGeneric>(baseApi => baseApi.post<IGeneric>(`/customers/ratings/create`, data))

export const addReaction = async (data:IReactionData) =>
    await apiCall<IAddReactionResponse>(baseApi => baseApi.put<IAddReactionResponse>(`/customers/socials/create-update/reaction/${data.commentId}/${data.reaction}`))

export const deleteReaction = async (data:{reactionId:string}) =>
    await apiCall<IGeneric>(baseApi => baseApi.delete<IGeneric>(`/customers/socials/delete/reaction/${data.reactionId}`))

export const hasPaidContentStatus = async (data:{contentType:'live'|'vod'|'season', _id:string}) => {
    // Guests have no purchases. Avoid an authenticated entitlement request while
    // they are simply browsing; the amount button is what opens the login prompt.
    if (useGuestAccessStore.getState().isGuest) {
        return {
            ok: true,
            status: 200,
            data: {status: 200, message: 'Guest access', data: {canView: false}},
        } as ApiResponse<IContentUserStatusResponse>;
    }
    return await apiCall<IContentUserStatusResponse>(baseApi =>
        baseApi.get<IContentUserStatusResponse>(`/customers/shared/check-content-payment/${data.contentType}/${data._id}`),
    );
}

export const fetchVODSource = async (videoId: string, type: 'vod'|'trailer'|'episode', download = false) =>
    await apiCall<IVideoSourceResponse>(baseApi => baseApi.get<IVideoSourceResponse>(`/customers/shared/vods/video-source/${videoId}/${type}${download ? '?download=true' : ''}`))

export const fetchDownloadSource = async (videoUploadId: string) =>
    await apiCall<IVideoSourceResponse>(baseApi => baseApi.get<IVideoSourceResponse>(`/customers/shared/vods/download-source/${videoUploadId}`))

export const contentCostApi = async () =>
    await apiCall<IPremiumContentCostResponse>(baseApi => baseApi.get<IPremiumContentCostResponse>(`/customers/shared/content-costs`))

export const fetchSeasonsForSeries = async ({pagination,_id}:{pagination:IPagination, _id:string}) =>
    await apiCall<ISeasonDataResponse>(baseApi => baseApi.get<ISeasonDataResponse>(`/customers/shared/vods/seasons/${_id}?page=${pagination.page}&limit=${pagination.limit}`))

export const fetchCastsByVOID = async ({pagination,_id}:{pagination:IPagination, _id:string}) =>
    await apiCall<ICastsResponse>(baseApi => baseApi.get<ICastsResponse>(`/customers/shared/get-casts?vodId=${_id}&page=${pagination.page}&limit=${pagination.limit}`))

export const fetchCastDetails = async (castId: string) =>
    await apiCall<IGeneric & {data: import('@/types/api/content.types').ICast}>(baseApi =>
        baseApi.get(`/customers/shared/casts/${castId}`),
    )

export const fetchVODDetails = async ({_id}:{_id:string}) =>
    await apiCall<IVodMetaResponse>(baseApi => baseApi.get<IVodMetaResponse>(`/customers/shared/vods/vod-meta/${_id}`))

export const fetchVODNotificationDetails = async ({_id}:{_id:string}) =>
    await apiCall<IVodDetailsResponse>(baseApi => baseApi.get<IVodDetailsResponse>(`/customers/shared/vods/details/${_id}`))

export type LibraryFilters = {
    search?: string;
    type?: 'movie'|'series'|'music-video'|'skit';
    access?: 'free'|'premium'|'original';
    genreId?: string;
    categoryId?: string;
    sort?: 'recommended'|'newest'|'popular'|'az';
    format?: 'vertical'|'short-film';
};

export const getDefaultLibrary = async ({pagination, filters = {}}:{pagination:IPagination; filters?:LibraryFilters}) => {
    const local = useGuestAccessStore.getState().isGuest
        ? await getGuestInterestPreferences()
        : {genreIds: [], categoryIds: []};
    const preferenceQuery = [
        local.genreIds.length ? `genreIds=${encodeURIComponent(local.genreIds.join(','))}` : '',
    ].filter(Boolean).join('&');
    const filterQuery = [
        filters.search?.trim() ? `search=${encodeURIComponent(filters.search.trim())}` : '',
        filters.type ? `type=${encodeURIComponent(filters.type)}` : '',
        filters.access ? `access=${encodeURIComponent(filters.access)}` : '',
        filters.genreId ? `genreId=${encodeURIComponent(filters.genreId)}` : '',
        filters.categoryId ? `categoryId=${encodeURIComponent(filters.categoryId)}` : '',
        filters.sort ? `sort=${encodeURIComponent(filters.sort)}` : '',
        filters.format ? `format=${encodeURIComponent(filters.format)}` : '',
    ].filter(Boolean).join('&');
    const query = [preferenceQuery, filterQuery].filter(Boolean).join('&');
    const path = `/customers/shared/vods/default-library?page=${pagination.page}&limit=${pagination.limit}${query ? `&${query}` : ''}`;
    const response = filters.type
        ? await getMergedVodList(path)
        : await Promise.all([
            getMergedVodList(path),
            getMergedVodList(`${path}&type=music-video`),
        ]).then(([general, musicVideos]) =>
            mergeArrayResponses(general, musicVideos),
        );
    if (response.ok && response.data) {
        const items = response.data.data ?? [];
        // The unfiltered Library is the complete catalogue. Only isolate music
        // videos when that tab is explicitly selected; other screens keep music
        // videos out through their own category-specific helpers.
        response.data.data = filters.type === 'music-video'
            ? filterMusicVideoContent(items)
            : filters.type
                ? filterGeneralVodContent(items)
                : items;
    }
    return response;
}

/** The dedicated Vertical feed: manual admin picks, then recent, then engagement-ranked items. */
export const getVerticalFeatured = async (pagination: IPagination = {page: 1, limit: 5}) =>
    await apiCall<IVODbyEnumIDResponse>(baseApi =>
        baseApi.get<IVODbyEnumIDResponse>(
            `/customers/media/vod/fetch/vertical-featured?page=${pagination.page}&limit=${Math.min(pagination.limit, 5)}`,
        ),
    );

export const getPersonalizedContent = async ({
    pagination,
    genreIds = [],
}: {
    pagination: IPagination;
    genreIds?: string[];
}) => {
    const params = [
        `page=${pagination.page}`,
        `limit=${pagination.limit}`,
        ...(genreIds.length ? [`genreIds=${encodeURIComponent(genreIds.join(','))}`] : []),
    ].join('&');
    const response = await getMergedVodList(
        `/customers/shared/vods/personalized?${params}`,
    );
    if (response.ok && response.data) {
        response.data.data = filterGeneralVodContent(response.data.data ?? []);
    }
    return response;
}

export const updateViewsCount = async (data:{content:string,contentType:'vod'|'episode'|'live'}) =>
    await apiCall<IGeneric>(baseApi => baseApi.post<IGeneric>(`/customers/view/content`, data))

export const getSubtitles = async (data:{parentId:string; parentType:'vod'|'episode'}) =>
    await apiCall<IVodSubtitleResponse>(baseApi => baseApi.get<IVodSubtitleResponse>(`/customers/shared/subtitles/fetch/${data.parentId}/${data.parentType}`))

