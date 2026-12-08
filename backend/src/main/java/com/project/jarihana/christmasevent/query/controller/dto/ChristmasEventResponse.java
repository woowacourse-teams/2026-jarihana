package com.project.jarihana.christmasevent.query.controller.dto;

import com.project.jarihana.christmasevent.domain.ChristmasAction;
import com.project.jarihana.christmasevent.query.service.dto.ChristmasEventResult;
import java.util.List;
import java.util.Map;
import java.util.stream.Collectors;

public record ChristmasEventResponse(List<String> myGiftIds, List<GiftRankingResponse> giftRanking,
                                     SnowmanWinnerResponse snowmanWinner, Map<String, SnowmanWinnerResponse> snowmanWinners,
                                     List<OrnamentResponse> ornaments) {
    public static ChristmasEventResponse from(ChristmasEventResult result) {
        Map<String, SnowmanWinnerResponse> winners = result.snowmanWinners().entrySet().stream()
                .collect(Collectors.toUnmodifiableMap(Map.Entry::getKey,
                        entry -> new SnowmanWinnerResponse(entry.getValue().memberId(), entry.getValue().nickname())));
        return new ChristmasEventResponse(result.myGiftIds(), result.giftRanking().stream()
                .map(item -> new GiftRankingResponse(item.memberId(), item.nickname(), item.count(), item.rank(), item.giftIds())).toList(),
                winners.get(ChristmasAction.LEGACY_WANTED_SNOWMAN_ID), winners,
                result.ornaments().stream().map(item -> new OrnamentResponse(
                        item.memberId(), item.author(), item.slot(), item.type(), item.message())).toList());
    }
    public record GiftRankingResponse(long memberId, String nickname, int count, int rank, List<String> giftIds) {}
    public record SnowmanWinnerResponse(long memberId, String nickname) {}
    public record OrnamentResponse(long memberId, String author, String slot, String type, String message) {}
}
