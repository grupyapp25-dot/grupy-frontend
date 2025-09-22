// components/InterestsSelector.js
import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';

const interestsData = [
  { id: 'music', label: 'Musica', icon: '🎵' },
  { id: 'food', label: 'Cibo', icon: '🍔' },
  { id: 'concerts', label: 'Concerti', icon: '🎤' },
  { id: 'travel', label: 'Viaggi', icon: '✈️' },
  { id: 'culture', label: 'Cultura', icon: '🏛️' },
  { id: 'books', label: 'Libri', icon: '📚' },
  { id: 'events', label: 'Eventi', icon: '📅' },
  { id: 'experiences', label: 'Esperienze', icon: '🧳' },
  { id: 'sports', label: 'Sport', icon: '🏀' },
];

export default function InterestsSelector({ selectedInterests, onSelect }) {
  return (
    <View style={styles.container}>
      {interestsData.map(({ id, label, icon }) => {
        const isSelected = selectedInterests.includes(id);
        return (
          <TouchableOpacity
            key={id}
            style={[styles.button, isSelected && styles.selectedButton]}
            onPress={() => onSelect(id)}
          >
            <Text style={styles.icon}>{icon}</Text>
            <Text style={[styles.label, isSelected && styles.selectedLabel]}>{label}</Text>
          </TouchableOpacity>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    marginVertical: 10,
  },
  button: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#aaa',
    borderRadius: 20,
    paddingHorizontal: 12,
    paddingVertical: 8,
    margin: 4,
  },
  selectedButton: {
    backgroundColor: '#4A90E2',
    borderColor: '#4A90E2',
  },
  icon: {
    fontSize: 18,
    marginRight: 6,
  },
  label: {
    fontSize: 14,
    color: '#333',
  },
  selectedLabel: {
    color: '#fff',
    fontWeight: 'bold',
  },
});
