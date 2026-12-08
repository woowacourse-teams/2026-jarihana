package com.project.jarihana.christmasevent.query.controller;

import com.project.jarihana.christmasevent.query.controller.dto.ChristmasEventResponse;
import com.project.jarihana.christmasevent.query.service.ChristmasEventQueryService;
import com.project.jarihana.common.auth.LoginMember;
import com.project.jarihana.common.response.ApiResponse;
import lombok.RequiredArgsConstructor;
import org.springframework.http.CacheControl;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequiredArgsConstructor
public class ChristmasEventQueryController {
    private final ChristmasEventQueryService service;

    @GetMapping("/groups/{groupId}/christmas-event")
    public ResponseEntity<ApiResponse<ChristmasEventResponse>> findEvent(@LoginMember long memberId, @PathVariable long groupId) {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore())
                .body(ApiResponse.success(ChristmasEventResponse.from(service.findEvent(groupId, memberId))));
    }
}
