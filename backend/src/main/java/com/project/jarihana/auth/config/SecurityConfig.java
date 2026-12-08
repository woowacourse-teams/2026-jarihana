package com.project.jarihana.auth.config;

import com.project.jarihana.auth.token.AccessTokenProvider;
import com.project.jarihana.auth.web.AccessDeniedResponder;
import com.project.jarihana.auth.web.JwtCookieAuthenticationFilter;
import com.project.jarihana.auth.web.UnauthenticatedEntryPoint;
import jakarta.servlet.DispatcherType;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.HttpMethod;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.annotation.web.configuration.EnableWebSecurity;
import org.springframework.security.config.annotation.web.configurers.AbstractHttpConfigurer;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.authentication.UsernamePasswordAuthenticationFilter;
import org.springframework.security.web.csrf.CookieCsrfTokenRepository;
import org.springframework.security.web.csrf.CsrfTokenRequestAttributeHandler;

@Configuration
@EnableWebSecurity
public class SecurityConfig {

    private static final String[] PUBLIC_PATHS = {"/oauth/**"};
    private static final String[] PUBLIC_GET_PATHS = {
            "/shop/products",
            "/games/gomoku/rooms",
            "/games/gomoku/invitations/*",
            "/home",
            "/sparrings",
            "/sparrings/*",
            "/sparrings/*/posts",
            "/sparrings/*/avatar-pools",
            "/sparrings/*/events",
            "/groups",
            "/groups/*",
            "/groups/*/calendar",
            "/groups/*/space",
            "/group-spaces/weather",
            "/group-spaces/blueprints",
            "/group-spaces/blueprints/*/default",
            "/group-spaces/furniture-catalog",
            "/groups/*/music",
            "/groups/*/music/events",
            "/groups/*/members",
            "/groups/*/recruitments",
            "/groups/*/recruitments/*",
            "/groups/*/activity-posts",
            "/groups/*/announcements",
            "/groups/*/announcements/*",
            "/activity-posts",
            "/activity-posts/*/comments",
            "/activity-posts/*/reactions/*",
            "/activity-post-comments/*/reactions/*",
            "/proposals",
            "/proposals/*",
            "/proposals/*/comments",
            "/events/pepero-day",
            "/events/pepero-day/rankings",
            "/games/stick-halving/rankings",
            "/games/chair-stack/runs/current",
            "/games/chair-stack/rankings",
            "/images/**",
            "/share/groups/*",
            "/invitations/links/*",
            "/assets/default-group.png"
    };
    private static final String[] PUBLIC_POST_PATHS = {
            "/auth/refresh", "/games/chair-stack/runs", "/games/chair-stack/drops"
    };

    /**
     * 가입 세션과 Access Token 중 하나만 있어도 되는 경로다. 필터는 Access Token만 이해하므로
     * 여기서 통과시키고, 자격 증명이 하나도 없을 때 거부하는 판단은 각 Service가 한다.
     */
    private static final String[] SESSION_OR_TOKEN_GET_PATHS = {"/members/me"};
    private static final String[] SESSION_OR_TOKEN_POST_PATHS = {
            "/members",
            "/auth/logout"
    };

    private final AccessTokenProvider accessTokenProvider;
    private final AuthCookieProperties authCookieProperties;
    private final UnauthenticatedEntryPoint unauthenticatedEntryPoint;
    private final AccessDeniedResponder accessDeniedResponder;

    public SecurityConfig(
            AccessTokenProvider accessTokenProvider,
            AuthCookieProperties authCookieProperties,
            UnauthenticatedEntryPoint unauthenticatedEntryPoint,
            AccessDeniedResponder accessDeniedResponder
    ) {
        this.accessTokenProvider = accessTokenProvider;
        this.authCookieProperties = authCookieProperties;
        this.unauthenticatedEntryPoint = unauthenticatedEntryPoint;
        this.accessDeniedResponder = accessDeniedResponder;
    }

    @Bean
    public SecurityFilterChain securityFilterChain(HttpSecurity http) throws Exception {
        JwtCookieAuthenticationFilter jwtAuthenticationFilter =
                new JwtCookieAuthenticationFilter(accessTokenProvider, authCookieProperties);
        http
                .csrf(csrf -> csrf
                        .csrfTokenRepository(csrfTokenRepository())
                        .csrfTokenRequestHandler(csrfTokenRequestHandler()))
                .httpBasic(AbstractHttpConfigurer::disable)
                .formLogin(AbstractHttpConfigurer::disable)
                .logout(AbstractHttpConfigurer::disable)
                .authorizeHttpRequests(requests -> requests
                        // Initial SSE requests authenticate and authorize normally. Completion dispatches
                        // only resume the existing response after its request-thread context is gone.
                        .requestMatchers(request -> request.getDispatcherType() == DispatcherType.ASYNC
                                && request.getRequestURI().substring(request.getContextPath().length())
                                        .matches("/games/(gomoku|rhythm-battle)/rooms/[0-9]+/events")).permitAll()
                        .requestMatchers(PUBLIC_PATHS).permitAll()
                        .requestMatchers(HttpMethod.GET, PUBLIC_GET_PATHS).permitAll()
                        .requestMatchers(HttpMethod.POST, PUBLIC_POST_PATHS).permitAll()
                        .requestMatchers(HttpMethod.GET, SESSION_OR_TOKEN_GET_PATHS).permitAll()
                        .requestMatchers(HttpMethod.POST, SESSION_OR_TOKEN_POST_PATHS).permitAll()
                        .anyRequest().authenticated())
                .exceptionHandling(handling -> handling
                        .authenticationEntryPoint(unauthenticatedEntryPoint)
                        .accessDeniedHandler(accessDeniedResponder))
                .addFilterBefore(jwtAuthenticationFilter, UsernamePasswordAuthenticationFilter.class);

        return http.build();
    }

    /**
     * 경로를 지정하지 않으면 context-path인 {@code /api}가 쿠키 path가 된다. 그러면 루트
     * 경로에서 뜨는 프론트엔드 문서가 {@code document.cookie}로 토큰을 읽지 못해
     * {@code X-XSRF-TOKEN} 헤더를 채울 수 없고, 모든 변경 요청이 403으로 막힌다.
     *
     * <p>Secure도 직접 정한다. 기본값은 요청의 {@code isSecure()}를 따르는데, 운영 백엔드는 앞단이
     * HTTPS를 끝낸 뒤 HTTP로 요청을 받으므로 그 값이 항상 거짓이라 쿠키가 Secure 없이 나간다.
     */
    private CookieCsrfTokenRepository csrfTokenRepository() {
        CookieCsrfTokenRepository repository = CookieCsrfTokenRepository.withHttpOnlyFalse();
        repository.setCookiePath("/");
        repository.setCookieCustomizer(cookie -> cookie.secure(authCookieProperties.secure()));
        return repository;
    }

    /**
     * CSRF 토큰을 지연 생성하지 않고 매 응답에 쿠키로 내린다.
     *
     * <p>기본 설정은 토큰을 읽는 쪽이 있을 때만 발급하는데, JSON API에는 그 지점이 없어
     * 프론트엔드가 토큰을 얻을 방법이 없다.
     */
    private CsrfTokenRequestAttributeHandler csrfTokenRequestHandler() {
        CsrfTokenRequestAttributeHandler handler = new CsrfTokenRequestAttributeHandler();
        handler.setCsrfRequestAttributeName(null);
        return handler;
    }
}
