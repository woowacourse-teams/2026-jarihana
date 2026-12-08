package com.project.jarihana.christmasevent.command.controller;

import com.project.jarihana.christmasevent.command.controller.dto.ChristmasActionRequest;
import com.project.jarihana.christmasevent.command.controller.dto.ChristmasActionResponse;
import com.project.jarihana.christmasevent.command.service.ChristmasEventCommandService;
import com.project.jarihana.christmasevent.query.controller.dto.ChristmasEventResponse;
import com.project.jarihana.christmasevent.query.service.ChristmasEventQueryService;
import com.project.jarihana.common.auth.LoginMember;
import com.project.jarihana.common.response.ApiResponse;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequiredArgsConstructor
public class ChristmasEventCommandController {
    private final ChristmasEventCommandService commands;
    private final ChristmasEventQueryService queries;

    @PostMapping("/groups/{groupId}/christmas-event/actions")
    public ResponseEntity<ApiResponse<ChristmasActionResponse>> performAction(
            @LoginMember long memberId, @PathVariable long groupId, @Valid @RequestBody ChristmasActionRequest request) {
        String outcome = commands.performAction(memberId, groupId, request.toCommand());
        var state = ChristmasEventResponse.from(queries.findEvent(groupId, memberId));
        return ResponseEntity.ok(ApiResponse.success(new ChristmasActionResponse(state, outcome)));
    }
}
