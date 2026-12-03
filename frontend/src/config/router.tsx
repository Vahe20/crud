import { isAxiosError } from 'axios';
import { createBrowserRouter, redirect } from 'react-router';
import { RouteError, RouteLoading } from '../components/routeFeedback';
import AuthPage from '../pages/available/authPage';
import MainLayout from '../layout/mainLayout';
import NotFound from '../pages/available/notFound';
import { ProfilePage } from '../pages/protected/profile';
import { UsersPage } from '../pages/protected/users';
import type { User } from '../types/user';
import { Axios } from './axios';

export const routes = createBrowserRouter([
  {
    path: '/',
    element: <AuthPage />,
  },
  {
    loader: async ({ request }) => {
      try {
        const { data } = await Axios.get<{ user: User }>('/auth/me', { signal: request.signal });
        return data.user;
      } catch (error) {
        if (isAxiosError(error) && error.response?.status === 401) return redirect('/');
        throw error;
      }
    },
    element: <MainLayout />,
    hydrateFallbackElement: <RouteLoading />,
    errorElement: <RouteError />,
    children: [
      { path: 'profile', element: <ProfilePage /> },
      {
        path: 'users',
        loader: async ({ request }) => {
          try {
            const { data } = await Axios.get<User[]>('/users', { signal: request.signal });
            return data;
          } catch (error) {
            if (isAxiosError(error)) {
              if (error.response?.status === 401) return redirect('/');
              if (error.response?.status === 403) return redirect('/profile');
            }

            throw error;
          }
        },
        element: <UsersPage />,
        errorElement: <RouteError />,
      },
    ],
  },
  { path: '*', element: <NotFound /> },
]);
