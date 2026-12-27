'use client'

/**
 * 个人中心的数据 hooks，PC 和 M 共用：视图只管展示，取数、缓存、重试都在这里。
 * 基于 SWR：同一个 key 多处使用只请求一次；切回标签页自动刷新；mutate() 手动刷新。
 */
import useSWR from 'swr'
import { userApi } from '@/apis/user'

export const useProfile = () => useSWR('user/profile', userApi.getProfile)

export const useOrders = (page = 1, pageSize = 5) =>
  useSWR(['user/orders', page, pageSize], () => userApi.getOrders({ page, pageSize }), { keepPreviousData: true })

export const useAddresses = () => useSWR('user/addresses', userApi.getAddresses)

export const useCoupons = () => useSWR('user/coupons', userApi.getCoupons)

/** 页头登录状态：未登录为 null（不会跳转登录页） */
export const useUserBrief = () => useSWR('user/brief', userApi.getBrief, { shouldRetryOnError: false })
