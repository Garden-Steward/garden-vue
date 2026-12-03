import { defineStore } from 'pinia';

import { fetchWrapper, router } from '@/helpers';

const baseUrl = `${import.meta.env.VITE_API_URL}`;
import { localStorageTokenKey } from '../constants';

export const useAuthStore = defineStore({
    id: 'auth',
    state: () => ({
        // initialize state from local storage to enable user to stay logged in
        user: JSON.parse(localStorage.getItem('user')),
        auth: {
            accessToken: localStorage.getItem(localStorageTokenKey),
        },
        returnUrl: null,
        loginModalOpen: false,
        // Optional: a phone or email to start the modal with (code sent right
        // away), and something to run once signed in.
        loginPrefill: null,
        afterLogin: null
    }),
    getters: {
        isLoggedIn: (state) => !!state.user,
        // Users & Permissions "Administrator" role. Match the name too, in case
        // the role's type slug differs from what Strapi derived at creation.
        isAdmin: (state) => {
            const role = state.user?.role;
            return role?.type === 'administrator' || String(role?.name || '').toLowerCase() === 'administrator';
        },
    },
    actions: {
        async initGoogle() {
            const { url } = await fetchWrapper.get(`${baseUrl}/OAuth/googleLogin`);
            console.log(url);
            window.location.href = url;
        },
        async loginGoogle( code ) {
            
            const { user, accessToken } = await fetchWrapper.post(`${baseUrl}/OAuth/google`, { code }).
            then(res => res);
      
            this.user = user;
            this.auth.status = 'logged_in';
            this.auth.accessToken = accessToken._id;
            localStorage.setItem('user', JSON.stringify(user));
            localStorage.setItem(localStorageTokenKey, this.auth.accessToken);
            
            router.push(this.returnUrl || '/manage');
        },
        setSession(jwt, user) {
            this.user = user;
            this.auth.status = 'logged_in';
            this.auth.accessToken = jwt;
            localStorage.setItem('user', JSON.stringify(user));
            localStorage.setItem(localStorageTokenKey, jwt);
            // Login responses don't carry the role; /users/me does.
            this.refreshRole();
        },
        async login(username, password, { redirect = true } = {}) {
            const { jwt, user } = await fetchWrapper.post(`${baseUrl}/api/auth/local?populate=role`, { identifier: username, password });
            this.setSession(jwt, user);
            if (redirect) {
                router.push(this.returnUrl || '/manage');
            }
            return user;
        },
        async forgot(email) {
            console.log("reset pw: ", email)
            const resp = await fetchWrapper.post(`${baseUrl}/api/auth/forgot-password`, { email });
            return resp
        },
        async setPassword(password, passwordConfirmation, code) {
            const {jwt, user} = await fetchWrapper.post(`${baseUrl}/api/auth/reset-password`, { password, passwordConfirmation, code });

            // update pinia state
            // this.user = user;
            // this.auth.status = 'logged_in';
            // this.auth.accessToken = jwt;
            // console.log("set pass", jwt)
            // // store user details and jwt in local storage to keep user logged in between page refreshes
            // localStorage.setItem('user', JSON.stringify(user));
            // localStorage.setItem(localStorageTokenKey, jwt);
            if (jwt && user ) {
                setTimeout(() => { router.push('/') }, 4000);
                return true;
            } else {
                return false;
            }


        },
        logout() {
            this.user = null;
            this.auth.accessToken = null
            this.auth.status = 'logged_out',
            localStorage.removeItem('user');
            router.push('/login');
        },
        async requestSmsCode(phone) {
            const phoneNumber = String(phone ?? '').replace(/\D/g, '');
            return fetchWrapper.post(`${baseUrl}/api/auth/sms-login/request`, { phoneNumber });
        },
        async verifySmsCode(phone, code) {
            const phoneNumber = String(phone ?? '').replace(/\D/g, '');
            const { jwt, user } = await fetchWrapper.post(`${baseUrl}/api/auth/sms-login/verify`, { phoneNumber, code: String(code ?? '').trim() });
            this.setSession(jwt, user);
            return user;
        },
        async requestEmailCode(email) {
            return fetchWrapper.post(`${baseUrl}/api/auth/email-login/request`, { email: String(email ?? '').trim() });
        },
        async verifyEmailCode(email, code) {
            const { jwt, user } = await fetchWrapper.post(`${baseUrl}/api/auth/email-login/verify`, { email: String(email ?? '').trim(), code: String(code ?? '').trim() });
            this.setSession(jwt, user);
            return user;
        },
        // The stored user is a snapshot from login, so a role changed in Strapi
        // (e.g. promoted to Administrator) wouldn't show until the next login.
        // Plain fetch, not fetchWrapper: a 401/403 here shouldn't log anyone out.
        async refreshRole() {
            if (!this.user || !this.auth.accessToken) return;
            try {
                const res = await fetch(`${baseUrl}/api/users/me?populate=role`, {
                    headers: { Authorization: `Bearer ${this.auth.accessToken}` }
                });
                if (!res.ok) return;
                const me = await res.json();
                if (!me?.role) return;
                this.user = { ...this.user, role: me.role };
                localStorage.setItem('user', JSON.stringify(this.user));
            } catch {
                // keep the stored role
            }
        },
        openLoginModal(returnUrl, { prefill = null, afterLogin = null } = {}) {
            this.returnUrl = returnUrl || null;
            this.loginPrefill = prefill;
            this.afterLogin = afterLogin;
            this.loginModalOpen = true;
        },
        closeLoginModal() {
            this.loginModalOpen = false;
            this.returnUrl = null;
            this.loginPrefill = null;
            this.afterLogin = null;
        },
        finishModalLogin() {
            const target = this.returnUrl;
            const after = this.afterLogin;
            this.loginModalOpen = false;
            this.returnUrl = null;
            this.loginPrefill = null;
            this.afterLogin = null;
            if (typeof after === 'function') {
                Promise.resolve().then(after).catch(() => {});
            }
            if (target) {
                router.push(target);
            }
        }
    }
});
