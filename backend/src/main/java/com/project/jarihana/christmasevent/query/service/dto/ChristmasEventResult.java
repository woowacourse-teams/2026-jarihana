package com.project.jarihana.christmasevent.query.service.dto;

import java.util.List;
import java.util.Map;

public record ChristmasEventResult(List<String> myGiftIds, List<GiftRanking> giftRanking,
                                   Map<String, SnowmanWinner> snowmanWinners, List<Ornament> ornaments) {
    public ChristmasEventResult {
        myGiftIds = List.copyOf(myGiftIds);
        giftRanking = List.copyOf(giftRanking);
        snowmanWinners = Map.copyOf(snowmanWinners);
        ornaments = List.copyOf(ornaments);
    }
    public record GiftRanking(long memberId, String nickname, int count, int rank, List<String> giftIds) {
        public GiftRanking {
            giftIds = List.copyOf(giftIds);
        }
    }
    public record SnowmanWinner(long memberId, String nickname) {}
    public record Ornament(long memberId, String author, String slot, String type, String message) {}
}
